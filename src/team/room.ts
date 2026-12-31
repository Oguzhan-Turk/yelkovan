import { clampToBox, CONFIG, createRng, distance, type Box, type Point, type Setting } from '../engine';
import { deriveSeed, type Rng } from '../engine/rng';
import { weekOf } from '../meta/team-record';
import { OFFICE } from '../settings/office';
import { TeamBot } from './bot';
import { BASEMENT, BASEMENT_ROOM, LOBBY, LOBBY_DOOR, LOBBY_ROOM, OFFICE_ELEVATOR, RIDING, lineUp, lobbyDoors, spotAround, type Place } from './building';
import { CatNight, mostSuspected, NOBODY, pickCat, pickStray, verdictOn, type VerdictKind } from './cat';
import { clothesOf, nameOf, skillOf, Stroller, type Around, type SavedColleague, type Someone } from './colleague';
import { FLAG, floorsFor, TEAM } from './config';
import { dealt, finalSeats, isStale, mixed, moveTo, pastAfter, pastWith, type Player } from './doors';
import { handedTo, holderOf, isDue, signOf } from './flag';
import { Floor } from './floor';
import { hasteOf, hopOff, hopOn, NEW_FUN, stepFun, toldOf, untilFun, type FunState, type Walker } from './lobby-fun';
import { blackoutMoment, blackoutNight, mercyAfter, offerTools, planTeamNight, tallyVotes, teamSurprise } from './night';
import { Bucket } from './gate';
import { printedStats } from './gazette';
import { bookRound, claim, claimedTonight, freshestTitle, closeSeason, enter, eveningsBefore, liftCalled, isRipe, nameOfMember, unclaim, guestBookOf, handOver, houseOf, isStranger, mergePeople, minutesAlone, newRecord, numberOf, oneMoreAlone, owns, rename, seasonOf, type BuildingRecord } from './record';
import { heldFace, holding, opensAt, reflected } from './mirror';
import { emptyHands, noStats, numbersOf, type Person } from './person';
import {
  DOT, HANDS_SHIFT, PROTOCOL, type Appearance, type Card, type ClientMessage, type Dot, type Emote, type FinalFloor, type FloorBrief, type House, type Mix, type Named, type OwnNumbers, type PersonInfo, type RoomEvent, type ServerMessage, type RoundNews, type Loss, type Visit,
} from './protocol';
import { LOBBY_OBJECTS, within } from './lobby-objects';
import { chairPace, isTool, LOOT_SPOTS, OFFER_SPOTS, paceWith, roll, spotOf, THINGS, type Loot, type Tool } from './things';
import { canHave, enoughFor, RoofVote, type Standing } from './roof';
import { awardTitles } from './titles';
import type { Transport } from './transport';
import { NEW_LIFT, NOBODY_UP, STILL, canLeave, isOpen, stepLift, untilLift, type LiftClock, type LiftNow, type LiftSetting, type Studio } from './lift';
import { surpriseOf, twistOf, type Twist } from './week';
import type { Farewell, Notice, TeamTitle } from './words';

type Hello = Extract<ClientMessage, { t: 'hello' }>;
type EndMessage = Extract<ServerMessage, { t: 'end' }>;

/**
 *   lobby:   everybody walks around on the ground floor
 *   draw:    the floors are settled, the elevators leave
 *   night, morning: the game
 *   end:     the roof; the result stays until somebody calls everybody back down: the host, or after a while whoever wants to
 *   roof:    the vote about the flag, by lift or right after the end; the lobby follows by itself
 *   closed:  nobody is left
 */
export type Phase = 'lobby' | 'draw' | 'night' | 'morning' | 'end' | 'roof' | 'closed';

export interface Outgoing {
  readonly to: readonly number[];
  readonly message: ServerMessage;
}

/** What survives when the host puts an idle room to sleep: plain data, one part per person. */
export interface SavedRoom {
  readonly seed: number;
  readonly round: number;
  readonly phase: 'lobby' | 'end';
  /** When the first game of this sitting began, how many had been played before it, and when somebody real was last heard of. */
  readonly sitting?: Sitting;
  readonly heardAt?: number;
  /** Number of the day it was opened on. */
  readonly evening?: number | null;
  /** The host's switch for the hidden cats; on when it is missing. */
  readonly cats?: boolean;
  /** And the one for guests who loot; on when it is missing. */
  readonly loot?: boolean;
  /** What co-workers fill it up to, and those who are here; none in a room from before that. */
  readonly crew?: number;
  readonly bots?: readonly SavedColleague[];
  /** What goes into their dice for the evening. */
  readonly secret?: string;
  /** Milliseconds they were alone that do not make a minute yet. */
  readonly alone?: number;
  readonly lift?: LiftSetting;
  /** Lifts of the waiting room, and the last pull of the lever. */
  readonly doors?: number;
  readonly pulled?: Mix;
  /** Who has gone, by profile: their floors tonight, and after which round. */
  readonly pasts?: readonly (readonly [who: string, past: string, round: number])[];
  /** What it was doing: whoever stands still at the doors must not have to wait anew because the room has slept. */
  readonly liftClock?: LiftClock & { readonly by: number };
  readonly studio?: Studio;
  /** The profile of whoever called the lift up to the studio last. */
  readonly caller?: string;
  readonly owner: number;
  /** Keys of people who were sent out. */
  readonly banned: readonly string[];
  /** And the ids of their profiles. */
  readonly bannedIds?: readonly string[];
  readonly nextId: number;
  readonly result: EndMessage | null;
  /** What the last issue of the gazette wrote about; a room from before that has none. */
  readonly printed?: SavedStats;
  /** What the lobby counts. */
  readonly fun?: FunState;
  /** Who has picked whose name last, and how many have this evening. */
  readonly came?: Came;
}
interface Sitting { readonly since: number | null; readonly before: number }
interface Came { readonly name: string; readonly count: number }
type SavedStats = ReturnType<typeof printedStats>;
export interface SavedPerson {
  readonly id: number;
  readonly key: string;
  readonly who?: string;
  readonly former?: readonly string[];
  readonly name: string;
  readonly called?: string;
  readonly look: Person['look'];
  readonly wear?: string;
  readonly card?: Card;
  readonly title?: TeamTitle;
  readonly watch: boolean;
  readonly watchNext: boolean;
  readonly shy?: boolean;
  readonly x: number;
  readonly y: number;
  readonly own: OwnNumbers | null;
  readonly fresh?: boolean;
  readonly seat?: number;
  readonly past?: string;
}

interface Blackout {
  readonly night: number;
  /** null until it happens; then when it ends on its own. */
  ends: number | null;
  /** Moment in its night. */
  at: number;
  lit: number;
  over: boolean;
}

/** What one floor goes through in a morning before it votes on its perk. */
interface Trial {
  readonly opens: number;
  /** People stand where they stand until then, the verdict stays until then. Nobody is asked when the first is the opening. */
  ends: number;
  shows: number;
  /** null while the ballots are open. */
  verdict: Extract<ServerMessage, { t: 'verdict' }> | null;
}

/** Something on its way from one floor to another; it counts in the morning. */
interface Theft {
  readonly by: Person;
  readonly from: number;
  readonly to: number;
  readonly thing: Loot | Tool;
}

/** A quiet game still says this often that it is there, so clients can keep their clocks. */
const QUIET_MS = 1000;
const MINUTE_MS = 60_000;
const HOUR_MS = CONFIG.secondsPerHour * 1000;
/** Where no night is going on nobody gets tired. */
const pairOf = (a: number, b: number): string => (a < b ? `${a} ${b}` : `${b} ${a}`);
const coarse = (x: number): number => Math.round(x / TEAM.briefStep) * TEAM.briefStep;
const HALL_WALK = { speed: CONFIG.walk.speed, tiredFactor: 1 };
const LOBBY_WALK = { speed: TEAM.lobby.speed, tiredFactor: 1 };
const BUILDING_SALT = 0xb17d;
const STROLL_SALT = 0x57a0;
const MIND_SALT = 0x3b07;
const WHIM_SALT = 0x3b08;
const SKILL_SALT = 0x3b09;
/** A secret as numbers, for a seed. Goes in last: whoever tries out every seed there is learns nothing about any other. */
const lettersOf = (secret: string): number[] => [...secret].map((c) => c.charCodeAt(0));

/**
 * A whole building, from the lobby to the roof. Pure and deterministic: time comes in
 * through `advance`, chance through the seed, and everything to be sent waits in the
 * outbox. It knows people, not connections.
 */
export class Room {
  private readonly people = new Map<number, Person>();
  private _phase: Phase = 'lobby';
  /** The room's clock, in milliseconds. */
  private time: number;
  /** Time handed in that does not fill a step yet. */
  private spare = 0;
  /** This evening; the building's own count goes on in its record. */
  private round = 0;
  private nextId = 1;
  /** Who came first this evening, or took over after they left for good. See `host`. */
  private opener = 0;
  private sitting: Sitting = { since: null, before: 0 };
  /** When somebody real last came in or did anything, also from before a sleep. */
  private heardAt: number;
  /** The day this evening began on, however late it gets. */
  private evening: number | null = null;
  private cats = true;
  private loot = true;
  /** Whoever called the lifts for the running round. */
  private starter = 0;
  private cut: { readonly by: string } | null = null;
  private news: RoundNews = {};
  /** What the lift is set to, and what it does. */
  private dialled: LiftSetting;
  private lift: LiftClock = STILL;
  private toldOpen = false;
  private toldRest = false;
  /** Since when the display asks whether they go on. */
  private asksSince = -Infinity;
  /** Lifts of the waiting room, and the last time somebody mixed who goes where. */
  private doors = 1;
  private pulled: Mix | null = null;
  private toldStale = false;
  /** The lifts are leaving: from here on their number stays, whoever comes or goes. */
  private isStarting = false;
  /** When everybody came down from a round. */
  private downAt = -Infinity;
  /** Whoever goes up to the studio leaves the room, and still has played here tonight. */
  private readonly pasts = new Map<string, { readonly past: string; readonly round: number }>();
  /** While everybody is on the roof about the flag. */
  private vote: RoofVote | null = null;
  private toldRoof = '';
  private toldVote = false;
  private readonly sits = new Map<number, Bucket>();
  private readonly dials: Bucket;
  private studio: Studio = NOBODY_UP;
  private _caller: string | null = null;
  /** How many people the co-workers fill the building up to; 0 for none of them. */
  private crew = 0;
  /** How often they may still be called or sent home. */
  private calls: Bucket;
  /** What they do in the lobby, and in a game; by the number of the person. */
  private readonly strollers = new Map<number, Stroller>();
  private readonly minds = new Map<number, TeamBot>();
  /** Last word from anybody real, and whether the co-workers had settled down since. */
  private lastWord: number;
  private settled = false;
  /** Milliseconds they alone have kept the room awake, on top of the minutes in the record. */
  private alone = 0;
  /** What they have said in the lobby since the last round, and how often the phone went from one of them to another in a row. */
  private said: Around['said'] = new Set();
  private handed = 0;
  private readonly banned = new Set<string>();
  private readonly bannedIds = new Set<string>();

  private floors: Floor[] = [];
  private nights: number = TEAM.nights.usual;
  private night = 0;
  private nightStart = 0;
  /** End of the current draw. */
  private ends = 0;
  /** When the morning is over. */
  private next = 0;
  /** By floor: "Who was the cat?", for those with a cat to look for. */
  private trials: (Trial | null)[] = [];
  /** By floor: when the tools come out, and until when the floor may gather around one. */
  private polls: { opens: number; ends: number }[] = [];
  /** By floor. */
  private offers: readonly (readonly Tool[])[] = [];
  /** Who stood at which of them, as last told. */
  private toldPolls: string[] = [];
  /** By floor, before the morning brought some back. */
  private morningMeters: number[] = [];
  /** This morning no night follows. */
  private closing = false;
  /** By floor, which of the tools it was; -1 for none, empty until that is settled. */
  private won: (number | null)[] = [];
  /** Tonight, by guest and floor. */
  private readonly visits = new Map<string, { who: number; to: number; helped: number; loot?: Loot | Tool; out?: 'caught' | 'rude'; by?: number }>();
  private thefts: Theft[] = [];
  /** By guest: who stands next to them to show them the door, and since when. */
  private readonly grips = new Map<number, { readonly by: number; readonly since: number }>();
  /** When something has last gone from hand to hand between two people. */
  private readonly friendly = new Map<string, number>();

  private blackout: Blackout | null = null;
  /** What the floors lost in every night so far, and how dear mistakes were in it. */
  private losses: { readonly night: number; readonly losses: readonly number[]; readonly mercy: number }[] = [];
  private mercy = 1;
  private result: EndMessage | null = null;
  private printed: SavedStats = [];
  /** In this game the light came back in time. */
  private lit = false;
  private lonelySince: number | null = null;
  /** Last time any player did anything. */
  private lastInput = 0;
  /** Everybody has been told that it falls asleep. */
  private drowsy = false;
  /** People whose connection the room wants to end, and why. */
  private dismissed: { readonly id: number; readonly why: Farewell }[] = [];
  private _farewell: Farewell = 'ended';
  /** What the lobby counts, and who had its phone when the lifts closed. */
  private fun: FunState = NEW_FUN;
  private came: Came | null = null;
  private pager: number | null = null;

  private outbox: Outgoing[] = [];
  private happened: { readonly at: Place | null; readonly event: RoomEvent }[] = [];
  /** What each place, and everybody, has been told last. */
  private readonly toldDots = new Map<Place, string>();
  private toldBrief = '';
  /** The part of it that cannot wait, and when it was told last. */
  /** The same for the basement. */
  private toldDark = '';
  private darkAt = -Infinity;
  private toldUrgent = '';
  private briefAt = -Infinity;
  private readonly toldGoods = new Map<Place, string>();
  private toldBlackout = '';
  private peopleChanged = false;
  private readonly toldAt = new Map<Place, number>();
  private dirty = false;
  private lastSnapshot: number;
  /** What the building remembers, with whatever has happened to it here. */
  private _record: BuildingRecord;
  private recordChanged = false;
  /** Its owner has deleted it. */
  razed = false;
  /** What is on tonight, as it was when the running round began. */
  private twist: Twist = 'plain';
  /** How often each person may still ask for the long lists. */
  private readonly asks = new Map<number, Bucket>();
  private readonly picks = new Map<number, Bucket>();
  /** Number of the day, from a clock the room does not have; without one the result bears no date. */
  today: (() => number) | null = null;
  /** The time of day in milliseconds, for what outlives this room: its own time stands still while nobody is here. */
  wall: (() => number) | null = null;
  /** From when on the people have to be told that the mirror holds somebody no longer. */
  private mirrorOpens = -Infinity;
  /** What the host slows time down by, for clients to know. */
  slow = 1;
  /** A fresh secret, from whoever makes the keys. See `salt`. */
  newKey: (() => string) | null = null;
  /**
   * This round's secret: goes into the lots for the hidden cats while co-workers play, and into every
   * die of theirs. Real people bring a key that nobody else knows; on a floor where all the others are
   * co-workers a client would know every one of them. No client ever hears of it.
   */
  private salt = '';
  /** The same for a whole evening: who among the co-workers is how good, and what they do in the lobby. Drawn when it is first needed. */
  private eveningSecret: string | null = null;

  constructor(
    private readonly seed: number,
    now = 0,
    private readonly setting: Setting = OFFICE,
    record: BuildingRecord | null = null,
  ) {
    this.time = now;
    this.lastSnapshot = now;
    this.heardAt = now;
    this.lastWord = now;
    this.calls = new Bucket(TEAM.bots.calls.perSecond, TEAM.bots.calls.burst, now);
    this.dials = new Bucket(TEAM.limits.dials.perSecond, TEAM.limits.dials.burst, now);
    this._record = record ?? newRecord({ dice: deriveSeed(seed, BUILDING_SALT), owner: null, day: 1 });
    this.dialled = this._record.lift ?? NEW_LIFT;
  }

  get record(): BuildingRecord {
    return this._record;
  }
  /** Whether it has changed since this was asked last: only then does it have to be written down. */
  /** Writes the record down, if it has changed since the last time that worked. */
  persist(write: (record: BuildingRecord) => void): void {
    if (!this.recordChanged) return;
    write(this._record);
    this.recordChanged = false;
  }
  private remember(record: BuildingRecord): boolean {
    if (record === this._record) return false;
    this._record = record;
    return (this.recordChanged = true);
  }
  private get building(): string {
    return this._record.name;
  }
  private get moment(): number {
    return this.wall?.() ?? this.time;
  }
  private get day(): number {
    return this.today?.() ?? 1;
  }
  /** Without a clock every evening is an ordinary one. */
  private get twistNow(): Twist {
    return this.today ? twistOf(eveningsBefore(this._record, this.evening ?? this.day)) : 'plain';
  }
  private isOwner({ who, former }: Pick<Person, 'who' | 'former'>): boolean {
    return owns(this._record, who, former);
  }

  get phase(): Phase {
    return this._phase;
  }
  get now(): number {
    return this.time;
  }
  /** Time matters: steps have to come in regularly. */
  get running(): boolean {
    return this._phase === 'draw' || this._phase === 'night' || this._phase === 'morning';
  }
  /** Milliseconds that are missing for the next step. */
  get untilStep(): number {
    return TEAM.stepMs - this.spare;
  }
  /** Something waits for the next snapshot, even though nothing is running. */
  get pending(): boolean {
    return this.dirty;
  }
  /** Real people only: co-workers keep no building awake. */
  get connected(): number {
    return this.real().filter((p) => p.here).length;
  }
  /** Milliseconds until a co-worker in the lobby takes the next step; null when none will. */
  get untilStir(): number | null {
    if (this._phase !== 'lobby') return null;
    const { awake } = this;
    const waits = [...this.strollers.values()].flatMap((s) => s.rests(this.time, awake, this.fun.pager !== null) ?? []);
    return waits.length === 0 ? null : Math.max(TEAM.stepMs, Math.min(...waits));
  }
  /** Somebody real has been doing something lately. */
  private get awake(): boolean {
    return this.time - this.lastWord < TEAM.bots.lobbyMs;
  }
  /** Milliseconds until the place of somebody who is away is given up; null when nobody's is. */
  get untilExpiry(): number | null {
    const left = this.everybody().filter((p) => this.canExpire(p)).map((p) => p.leftAt + TEAM.awayMs - this.time);
    return left.length === 0 ? null : Math.max(0, Math.min(...left));
  }
  /** Milliseconds until something in the lobby happens by itself; null when it takes somebody to move. */
  get untilFun(): number | null {
    if (this._phase === 'roof') return Math.max(0, this.vote!.ends - this.time);
    if (this._phase !== 'lobby') return null;
    const moments = [untilFun(this.fun, this.walkers(), this.time), untilLift(this.lift, this.time), this.line && Math.max(0, this.line.next - this.time)].filter((ms) => ms !== null);
    return moments.length === 0 ? null : Math.min(...moments);
  }
  /** Why the room closed. */
  get farewell(): Farewell {
    return this._farewell;
  }

  // --- People ------------------------------------------------------------------

  /** `freshKey` is the secret a new person will be known by; it has to be impossible to guess. */
  join(hello: Hello, freshKey: string): { readonly id: number } | { readonly refused: Farewell } {
    if (this._phase === 'closed') return { refused: this._farewell };
    const [who, former] = [hello.who ?? null, hello.former ?? []];
    // Whoever was sent out and keeps knocking is no company; on another day they are welcome again
    if (!this.isNewEvening && this.isBanned(hello.key, who, former)) return { refused: 'kicked' };
    this.hear();
    this.lastWord = this.time;
    const known = hello.key === null ? undefined : this.real().find((p) => p.key === hello.key);
    hello = this.reflect(hello, [...(known ? idsOf(known) : []), ...(who === null ? [] : [who, ...former])]);
    if (known) {
      known.here = true;
      known.goesUp = -Infinity;
      if (who !== null) Object.assign(known, { who, former });
      this.remember(enter(this._record, known.who, known.former));
      known.walking = false;
      known.movedAt = this.time;
      if (this._phase === 'lobby') appear(known, hello);
      known.shy = hello.shy === true;
      this.greet(known, true);
      if (this._phase === 'roof') this.stepRoof(true);
      this.checkGuestPlace(known);
      return { id: known.id };
    }

    const inLobby = this._phase === 'lobby';
    const watchers = this.everybody().filter((p) => p.watchNext).length;
    // Co-workers take nobody's place: they make room
    const playersFull = this.real().length - watchers >= TEAM.maxPlayers;
    if (!hello.watch && playersFull && inLobby) return { refused: 'full' };
    const watchNext = hello.watch || playersFull;
    if (watchNext && watchers >= TEAM.maxWatchers) return { refused: 'full' };

    const id = this.nextId++;
    const person = somebody({
      id, key: freshKey, who, former, name: hello.name || `Misafir ${id}`, look: hello.look, wear: hello.wear, card: hello.card,
      watch: inLobby ? hello.watch : true, watchNext, shy: hello.shy === true,
    }, this.time);
    // The first player takes a room over that only cats have found so far, like after a restart.
    const amongCats = !watchNext && this.real().every((p) => p.watchNext);
    const before = who === null ? undefined : this.pasts.get(who);
    if (before) person.past = pastAfter(before.past, this.round - before.round);
    this.people.set(id, person);
    if (this.opener === 0 || amongCats) this.opener = id;
    this.remember(enter(this._record, person.who, person.former));
    this.evening ??= this.day;
    // Whoever comes in the middle of a game slips in through the stairs, as a cat.
    if (this._phase === 'night' || this._phase === 'morning') this.put(person, 0, OFFICE_ELEVATOR, id % 7);
    else this.put(person, LOBBY, LOBBY_ROOM.start, id % 20);
    this.muster();
    // It is leaving: whoever still catches it has a floor like the others
    if (this.lift.leaves !== null && this.dialled.game === 'night') this.dealRest();
    this.greet(person, false);
    if (this._phase === 'roof') this.stepRoof(true);
    if (watchNext && !hello.watch) this.note(person, 'game-full');
    return { id };
  }

  /**
   * The connection is gone. The person stays, on a coffee break: through a whole game if
   * they have a floor in it, otherwise for as long as a page takes to reload.
   */
  drop(id: number): void {
    const person = this.people.get(id);
    if (!person || !person.here) return;
    // Gone up to the studio: that is no coffee break
    if (this.isGoingUp(person)) return this.remove(person);
    person.here = false;
    person.leftAt = this.time;
    person.walking = false;
    this.floors[person.at]?.goods.drop(person, this.time);
    this.playFun();
    this.peopleMoved();
    this.stepRoof(true);
  }

  /**
   * Who may start games: the owner of the building, or else whoever came first this evening, as
   * long as they are here and play. While they are not, somebody stands in for them. A cat only
   * does it while no player is here.
   */
  get host(): number {
    const here = this.real().filter((p) => p.here);
    const players = here.filter((p) => !p.watchNext);
    const from = players.length > 0 ? players : here;
    return (from.find((p) => this.isOwner(p)) ?? from.find((p) => p.id === this.opener) ?? from[0])?.id ?? 0;
  }

  /** People whose connections are to be cut, and why. */
  takeDismissed(): { readonly id: number; readonly why: Farewell }[] {
    const out = this.dismissed;
    this.dismissed = [];
    return out;
  }

  private kick(id: number): void {
    const person = this.people.get(id);
    // Whoever happens to have the lever tonight cannot keep the owner out of their own building
    // How many co-workers there are is asked for with `crew`
    if (!person || person.bot !== null || id === this.host || this.isOwner(person)) return;
    const ids = idsOf(person);
    const host = this.people.get(this.host);
    // Two tabs of one profile: whoever sends one of them out does not mean themselves
    const isOwnTab = host !== undefined && idsOf(host).some((x) => ids.includes(x));
    if (!isOwnTab) for (const x of ids) this.bannedIds.add(x);
    // Their other tabs go with them
    for (const p of isOwnTab ? [person] : this.real().filter((q) => q === person || (!this.isOwner(q) && idsOf(q).some((x) => ids.includes(x))))) {
      this.banned.add(p.key);
      if (p.here) this.dismissed.push({ id: p.id, why: 'kicked' });
      this.remove(p);
    }
    for (const list of [this.banned, this.bannedIds]) for (const oldest of [...list].slice(0, -TEAM.limits.banned)) list.delete(oldest);
  }

  /** Sent out for this evening, by the line or by the profile. Never the owner of the building, whatever has happened. */
  private isBanned(key: string | null, who: string | null, former: readonly string[]): boolean {
    if (owns(this._record, who, former)) return false;
    return (key !== null && this.banned.has(key)) || [who, ...former].some((x) => x !== null && this.bannedIds.has(x));
  }

  /**
   * Whoever has a floor in a running game keeps their place until the end. On the roof
   * nobody goes: the darts that stick to them, and theirs, would go with them.
   */
  private canExpire(p: Person): boolean {
    return !p.here && this._phase !== 'roof' && !(this.running && p.home !== null);
  }

  private expire(): void {
    for (const p of this.everybody()) if (this.canExpire(p) && this.time - p.leftAt >= TEAM.awayMs) this.remove(p);
  }

  private remove(person: Person): void {
    const { host } = this;
    if (person.who !== null && person.past !== '') {
      this.pasts.delete(person.who);
      this.pasts.set(person.who, { past: person.past, round: this.round });
      for (const oldest of [...this.pasts.keys()].slice(0, -TEAM.limits.banned)) this.pasts.delete(oldest);
    }
    this.people.delete(person.id);
    this.asks.delete(person.id);
    this.sits.delete(person.id);
    this.picks.delete(person.id);
    if (this.opener === person.id) this.opener = host === person.id ? 0 : host;
    this.strollers.delete(person.id);
    this.minds.delete(person.id);
    if (person.bot === null) this.muster();
    this.playFun();
    this.peopleMoved();
    if (this._phase !== 'morning' || person.home === null) return;
    // Whoever voted for them may vote again
    for (const p of this.people.values()) {
      if (p.accuses === person.id) p.accuses = null;
      if (p.eyes !== person.id) continue;
      p.eyes = null;
      p.hadSay = true;
    }
    this.tellBallots(person.home);
  }

  /** Ends everything: nobody is coming back. */
  close(why: Farewell = 'ended'): void {
    // A minute that was begun counts, or many short evenings would be free
    if (this.alone > 0) this.remember(oneMoreAlone(this._record, this.day));
    this.alone = 0;
    this._phase = 'closed';
    this._farewell = why;
    this.dirty = false;
    this.strollers.clear();
    this.minds.clear();
    this.people.clear();
    this.floors = [];
  }

  // --- Messages ----------------------------------------------------------------

  /** They have been at it for long enough to be asked whether they go on. Never in the middle of anything, and nobody is thrown out. */
  private get isLongSitting(): boolean {
    const { since, before } = this.sitting;
    return since !== null && (this.time - since >= TEAM.sitting.maxAgeMs || this.round - before >= TEAM.sitting.maxGames);
  }
  private noteRest(): void {
    if (this.isLongSitting && !this.toldRest) this.asksSince = this.time;
    this.toldRest = this.isLongSitting;
  }
  private get isPause(): boolean {
    return !this.running && this._phase !== 'roof' && this.time - this.heardAt >= TEAM.sitting.pauseMs;
  }
  private get isNewEvening(): boolean {
    return this.isPause && this.evening !== null && this.evening !== this.day;
  }
  /** Somebody real is here. After a long silence that is a new sitting, and on another day another evening. */
  private hear(): void {
    if (this.moment >= this.mirrorOpens) this.peopleMoved();
    if (this.isPause) {
      this.sitAnew();
      if (this.isNewEvening) {
        this.evening = this.day;
        this.eveningSecret = null;
        for (const p of this.people.values()) p.past = '';
        this.pasts.clear();
        this.banned.clear();
        this.bannedIds.clear();
        this.tellHouse();
      }
      if (this._phase === 'lobby') this.tellLobby();
    }
    this.heardAt = this.time;
  }
  private sitAnew(): void {
    this.sitting = { since: null, before: this.round };
  }

  /** Something a person wants. Whatever is not possible right now is ignored. */
  handle(id: number, message: ClientMessage): void {
    const person = this.people.get(id);
    if (!person || !person.here) return;
    // What co-workers do is no sign that anybody is awake
    if (person.bot === null) {
      this.hear();
      this.lastWord = this.time;
      this.wake();
    }
    switch (message.t) {
      case 'hello':
        return;
      case 'move':
        return this.move(person, message, message.w);
      case 'act':
        return this.act(person, message);
      case 'ride':
        return person.watch ? this.sneak(person, message.to) : this.ride(person, message.to);
      case 'emote':
        return this.emote(person, message.k);
      // No reader lets these through any more
      case 'purr':
      case 'vote':
      case 'accuse':
        return;
      case 'meet':
        person.meets = message.id === 0 || message.id === id ? null : { id: message.id, since: this.time };
        return;
      case 'put':
        if (this._phase === 'night' && !person.watch && this.floors[person.at]?.playing && this.floors[person.at]!.goods.putDown(person, this.time)) this.dirty = true;
        return;
      case 'buzz':
        return this.buzz(person);
      case 'hop':
        return this.hop(person, message.on);
      case 'hide':
        return this.hide(person, message.thing);
      case 'prank':
        return this.prank(person, message);
      case 'shy':
        person.shy = message.on;
        return;
      case 'cats':
        if (id !== this.host || this._phase !== 'lobby' || this.cats === message.on || !this.mayChange(person)) return;
        this.cats = message.on;
        this.tellLobby();
        return;
      case 'loot':
        if (id !== this.host || this._phase !== 'lobby' || this.loot === message.on || !this.mayChange(person)) return;
        this.loot = message.on;
        this.tellLobby();
        return;
      case 'finish':
        // Whoever has started it, or whoever stands in for them
        if (!this.running || id !== this.ender) return;
        return this.finishEarly(person);
      case 'crew':
        return this.callCrew(person, message.n);
      case 'seat':
        return this.allowance(this.sits, person, TEAM.limits.seats).take(this.time) ? this.sit(person, message.to) : undefined;
      case 'mix':
        return this.pullLever(person);
      case 'look': {
        const seen = this.reflect(message, idsOf(person));
        if (this.running || JSON.stringify(seenOf(seen)) === JSON.stringify(seenOf(person)) || !this.mayChange(person)) return;
        appear(person, seen);
        return this.peopleMoved();
      }
      case 'role':
        return this.changeRole(person, message.watch);
      case 'dial':
        return this.dial(person, message);
      case 'call':
        return this.callLift(person, message.on);
      case 'up':
        // By oneself only to where somebody is
        if (this._phase !== 'lobby' || this.studio.n === 0) return;
        person.goesUp = this.time;
        return this.send([id], { t: 'up' });
      case 'again':
        // Nobody is stuck up there because of one person
        if (this._phase !== 'end' || (id !== this.host && this.time < (this.result?.opens ?? Infinity))) return;
        return this.toLobby();
      case 'roof':
        if (id !== this.host || this._phase !== 'end' || !this.mayVote) return;
        return this.climb();
      case 'throw':
        return this.throwDart(person, message.at);
      case 'building':
        if (this._phase !== 'lobby' || !this.isOwner(person) || !this.mayChange(person)) return;
        this.remember(rename(this._record, message.name));
        this.tellLobby();
        return;
      case 'season':
      case 'book':
        return this.lookUp(person, message.t);
      case 'claim':
        return this.allowance(this.picks, person, TEAM.limits.picks).take(this.time) ? this.claim(person, message.n) : undefined;
      case 'unclaim':
        return this.allowance(this.picks, person, TEAM.limits.picks).take(this.time) ? this.unclaim(person) : undefined;
      case 'close':
        // Pressed twice, the second one is for a season that is closed already
        if (!this.mayRule(person) || message.n !== this._record.season || !isRipe(this._record, this.day)) return;
        return this.settleHouse(closeSeason(this._record, this.day));
      case 'pass': {
        const heir = this.people.get(message.id);
        // Somebody who is away may never come back, and the building with them
        if (!this.mayRule(person) || !heir?.here || !heir.who || heir.who === person.who) return;
        this.settleHouse(handOver(this._record, heir.who));
        return this.peopleMoved();
      }
      case 'merge':
        if (!this.mayRule(person)) return;
        this.settleHouse(mergePeople(this._record, message.a, message.b));
        // The other half of the owner may be here, too
        return this.peopleMoved();
      case 'raze':
        if (!this.mayRule(person)) return;
        this.razed = true;
        return this.close('gone');
      case 'kick':
        if (id === this.host) this.kick(message.id);
        return;
    }
  }

  /** A night starts: until their evening is over the mirror holds everybody's face (mirror.ts). The studio does the same for a word game. */
  private holdFaces(): void {
    const people = this.real();
    const mirror = holding(this._record.mirror, this.moment, people.map((p) => ({ ids: idsOf(p), wear: p.wear })));
    if (mirror) this.remember({ ...this._record, mirror });
    // Somebody with two tabs has one face from now on
    for (const p of people) p.wear = this.reflect(p, idsOf(p)).wear;
    this.peopleMoved();
  }
  /** How somebody wants to look, with the face the mirror holds for them. */
  private reflect<T extends { readonly wear?: string | undefined }>(seen: T, ids: readonly string[]): T {
    return reflected(this._record.mirror, this.moment, ids, seen);
  }

  /** Everybody hears about looks, roles and names, so nobody gets to change theirs all the time. */
  private mayChange(person: Person): boolean {
    if (this.time - person.changedAt < TEAM.limits.changeMs) return false;
    person.changedAt = this.time;
    return true;
  }

  /** The building is the owner's, but not in the middle of a round. */
  private mayRule(person: Person): boolean {
    return (this._phase === 'lobby' || this._phase === 'end') && this.isOwner(person);
  }

  private settleHouse(record: BuildingRecord): void {
    if (this.remember(record)) this.tellHouse();
  }

  /** The long lists, to whoever asks, and not too often. */
  private lookUp(person: Person, what: 'season' | 'book', refused = false): void {
    if (this.running) return;
    if (!this.allowance(this.asks, person, TEAM.limits.asks).take(this.time)) return;
    if (what === 'season') return this.send([person.id], seasonOf(this._record, person.who));
    const book = guestBookOf(this._record, { who: person.who, former: person.former, evening: this.tonight, here: this.whoIsHere });
    this.send([person.id], refused ? { ...book, refused: true } : book);
  }

  private allowance(all: Map<number, Bucket>, person: Person, { perSecond, burst }: { readonly perSecond: number; readonly burst: number }): Bucket {
    const bucket = all.get(person.id) ?? new Bucket(perSecond, burst, this.time);
    all.set(person.id, bucket);
    return bucket;
  }
  /** Whether a claim or a look into the book of this person would be listened to now. */
  listens(id: number, what: 'claim' | 'book'): boolean {
    const person = this.people.get(id);
    if (!person || !this.mayBeSomebodyElse) return false;
    return what === 'claim' ? this.allowance(this.picks, person, TEAM.limits.picks).has(this.time) : this.allowance(this.asks, person, TEAM.limits.asks).has(this.time);
  }

  // --- Picking one's own name from the list ----------------------------------------------

  private get tonight(): number {
    return this.evening ?? this.day;
  }
  /** Ids of everybody who is connected, here or in the studio upstairs. Not for any message. */
  get whoIsHere(): readonly string[] {
    return [...this.real().filter((p) => p.here).flatMap(idsOf), ...this.upstairs];
  }
  /**
   * What can be seen of it from the street (glance.ts): the names of the real people who are here, and the floors that are
   * played. Somebody who is here on two devices is one. `ids`: who they are, for the server alone.
   */
  onShow(isThere: (id: number) => boolean = () => true): { readonly names: readonly string[]; readonly floors: number; readonly ids: readonly string[] } {
    // In the order they have come, also after a sleep: a sign does not shuffle its names
    const here = this.real().filter((p) => p.here && isThere(p.id)).sort((a, b) => a.id - b.id);
    const people = here.filter((p, i) => p.who === null || here.findIndex(({ who }) => who === p.who) === i);
    return { names: people.map((p) => p.name), floors: this.running ? Math.max(1, this.floors.length) : 0, ids: here.flatMap(idsOf) };
  }
  /** Who is in the studio of the word game: the server knows, and says so before a name is picked. */
  upstairs: readonly string[] = [];
  /** Neither in a round nor while the darts fly: they know people by who they were when it began. */
  private get mayBeSomebodyElse(): boolean {
    return !this.running && this._phase !== 'roof';
  }
  private claim(person: Person, n: number): void {
    if (!this.mayBeSomebodyElse) return;
    const record = claim(this._record, person, n, this.tonight, this.whoIsHere);
    // Taken, its owner is here after all, or pressed too soon: they hear so, with the list as it is now
    if (!record || !this.mayChange(person)) return this.lookUp(person, 'book', true);
    person.called = person.name;
    person.name = nameOfMember(record, n);
    this.came = { name: person.name, count: (this.came?.count ?? 0) + 1 };
    this.settleHouse(record);
    this.peopleMoved();
  }
  private unclaim(person: Person): void {
    if (!this.mayBeSomebodyElse || !claimedTonight(this._record, person, this.tonight)) return;
    person.name = person.called ?? `Misafir ${person.id}`;
    this.settleHouse(unclaim(this._record, person, this.tonight)!);
    this.peopleMoved();
  }
  /** The studio has written something into the record. */
  adopt(record: BuildingRecord): void {
    // In the middle of a round everybody hears of it with its result
    if (!this.remember(record) || this.running) return;
    this.tellHouse();
    // A game more: the key of the roof may have lit up
    this.stepLift();
  }

  takeOutbox(): Outgoing[] {
    const out = this.outbox;
    this.outbox = [];
    return out;
  }

  // --- Time --------------------------------------------------------------------

  /** Lets time pass. A running game goes in fixed steps, so it does not matter in which portions it comes. */
  advance(ms: number): void {
    let left = Math.max(0, ms);
    while (this.running && this.spare + left >= TEAM.stepMs) {
      left -= TEAM.stepMs - this.spare;
      this.spare = 0;
      this.step();
    }
    if (this.running) {
      this.spare += left;
      return;
    }
    if (this._phase === 'closed') return;
    const passed = left + this.spare;
    const stirring = this.untilStir !== null;
    this.time += passed;
    if (stirring) this.countAlone(Math.min(passed, this.time - this.lastWord - TEAM.bots.alone.asleepAfterMs));
    this.refill(passed / 1000);
    this.spare = 0;
    // After a sleep nobody makes up for the walks they have missed
    if (this._phase === 'lobby') this.stroll(Math.min(passed, TEAM.maxCatchUpMs) / 1000);
    this.playFun();
    this.expire();
    this.stepRoof();
    // Somebody has come or gone after the last night: there may be enough for a vote now, or no longer
    if (this._phase === 'end' && this.mayVote !== this.toldVote) this.tellHouse();
    if (this.dirty && this.time - this.lastSnapshot >= TEAM.stepMs) this.snapshot();
  }

  /**
   * The first is back in a waiting room that stood empty, and so still: it catches up with the time of day, which is
   * what it goes by after a sleep. The sitting goes on, and is no longer for it.
   */
  skip(ms: number): void {
    if (this._phase !== 'lobby') return;
    this.time += ms;
    const { since } = this.sitting;
    if (since !== null) this.sitting = { ...this.sitting, since: since + ms };
    for (const p of this.everybody()) if (!p.here) p.leftAt += ms;
  }

  private step(): void {
    this.time += TEAM.stepMs;
    this.refill(TEAM.stepMs / 1000);
    for (const p of this.people.values()) if (p.walking && this.time - p.movedAt > TEAM.walk.staleMs) p.walking = false;

    this.playFun();
    if (this._phase === 'draw' && this.time >= this.ends) this.startNight();
    else if (this._phase === 'night') this.stepNight();
    else if (this._phase === 'morning') this.stepMorning();

    this.checkDrowsy();
    this.expire();
    this.checkLonely();
    if (this.running || this.dirty) this.snapshot();
    // They have heard the news with everybody else, and act on it
    if (this.running) for (const mind of this.minds.values()) mind.think(TEAM.stepMs / 1000);
  }

  /** A word from somebody real, whoever they are. */
  private wake(): void {
    this.lastInput = this.time;
    if (!this.drowsy) return;
    this.drowsy = false;
    this.happened.push({ at: null, event: { e: 'drowsy', ends: 0 } });
    this.dirty = true;
  }
  /** On the room's own clock: a round is given up when nobody real has done anything for a long time, and says so before. */
  private checkDrowsy(): void {
    if (this._phase !== 'night' && this._phase !== 'morning') return;
    const ends = this.lastInput + TEAM.noddedOffMs;
    if (this.time >= ends) return this.nodOff();
    if (this.drowsy || ends - this.time > TEAM.drowsyMs) return;
    this.drowsy = true;
    this.happened.push({ at: null, event: { e: 'drowsy', ends } });
  }
  /** A game that only cats watch does not go on forever. */
  private checkLonely(): void {
    if (this.real().some((p) => p.here && !p.watch)) this.lonelySince = null;
    else if (this.lonelySince === null) this.lonelySince = this.time;
    else if (this.time - this.lonelySince >= TEAM.lonelyMs) this.close();
  }

  // --- Lobby and draw ------------------------------------------------------------

  private changeRole(person: Person, watch: boolean): void {
    if (person.watchNext === watch || !this.mayChange(person)) return;
    const others = this.real().filter((p) => p !== person && p.watchNext === watch).length;
    if (others >= (watch ? TEAM.maxWatchers : TEAM.maxPlayers)) return watch ? undefined : this.note(person, 'game-full');
    person.watchNext = watch;
    if (this._phase === 'lobby') person.watch = watch;
    this.muster();
    this.playFun();
    this.peopleMoved();
  }

  private players(): Person[] {
    return this.everybody().filter((p) => !p.watch && !this.isLeaving(p));
  }
  /** Everybody but the co-workers. */
  private real(): Person[] {
    return this.everybody().filter((p) => p.bot === null);
  }
  private isLeaving(person: Person): boolean {
    return this.strollers.get(person.id)?.leaving === true;
  }

  // --- Co-workers -----------------------------------------------------------------------

  /**
   * In the lobby: as many co-workers as it takes to fill the building up to what was asked for.
   * Whoever is only on a coffee break keeps their place, unless the lifts are here (`leaving`).
   */
  /** The building is filled up to `n` people, by whoever may start the round. */
  private callCrew(person: Person, n: number): void {
    if ((person.id !== this.host && !this.isOwner(person)) || this._phase !== 'lobby' || this.crew === n) return;
    // Too often: whoever asks is told how it is
    if (!this.calls.take(this.time) || (n > 0 && this.crewIsHome)) return this.tellLobby([person.id]);
    this.crew = n;
    this.line = null;
    this.muster();
    this.tellLobby();
  }
  /**
   * The support line by the lifts, for whoever may start and stands at it. Lifting it makes it ring; until
   * somebody picks up it can be hung up again, and then nobody comes. With co-workers in the house it sends them home.
   */
  private buzz(person: Person): void {
    if (person.watch || person.at !== LOBBY || person.walking || !within(person, LOBBY_OBJECTS.intercom.zone)) return;
    if (this._phase !== 'lobby' || (person.id !== this.host && !this.isOwner(person))) return;
    if (this.line && !this.line.isAnswered) return this.hangUp();
    if (this.line || this.players().some((p) => p.bot !== null)) return this.callCrew(person, 0);
    const real = this.real().filter((p) => p.here && !p.watch).length;
    const to = TEAM.bots.sizes.find((n) => n > real);
    if (to === undefined || this.crewIsHome || !this.calls.take(this.time)) return this.tellLobby([person.id]);
    this.line = { by: person.id, to, next: this.time + TEAM.bots.line.ringMs, isAnswered: false };
    this.tellLobby();
  }
  // --- The lift ---------------------------------------------------------------------------

  /** Whoever chooses, and presses the button. */
  private dial(person: Person, { game, nights }: LiftSetting): void {
    if (person.id !== this.host || this._phase !== 'lobby') return;
    const { dialled } = this;
    if (game === 'roof' && !this.mayVote) return this.tellLobby([person.id]);
    if (dialled.game === game && dialled.nights === nights) return;
    // Too often: whoever turns it is told how it is
    if (!this.dials.take(this.time)) return this.tellLobby([person.id]);
    this.dialled = { game, nights };
    // What was called was another game
    this.lift = STILL;
    this.countDoors();
    this.stepLift();
    this.tellLobby();
  }
  private callLift(person: Person, on: boolean): void {
    if (this._phase !== 'lobby' || on === (this.lift.leaves !== null) || !this.mayCall(person)) return;
    if (!this.dials.take(this.time)) return this.tellLobby([person.id]);
    if (!on) {
      this.lift = STILL;
      this.countDoors();
    }
    // Whoever has not been asked yet is asked now; to press again is the answer, and up they go
    else if (this.isLongSitting && this.dialled.game !== 'roof' && !(this.toldRest && this.time - this.asksSince >= TEAM.sitting.askMs)) return this.tellLobby();
    else if (canLeave(this.dialled.game, this.waiting())) {
      if (this.isLongSitting && this.dialled.game !== 'roof') this.sitAnew();
      // Not over the heads of those who are still looking where they will go
      this.lift = { leaves: Math.max(this.time, this.mixEnds) + TEAM.lift.countMs, waitingSince: null };
      this.starter = person.id;
      if (this.dialled.game === 'night') this.dealRest();
      this.setFun(hopOff(this.fun, this.time));
    } else return this.note(person, 'too-few');
    this.tellLobby();
  }
  // --- Who goes to which floor (doors.ts) -------------------------------------------------

  private get mixEnds(): number {
    return this.pulled ? this.pulled.at + TEAM.mix.showMs : -Infinity;
  }
  private get isStale(): boolean {
    return this.doors > 1 && isStale(this.tags(this.players().filter((p) => p.here)));
  }
  private tags(people: readonly Person[] = this.players()): readonly Player[] {
    return people.map(({ id, seat, past, bot }) => ({ id, seat, past, bot: bot !== null }));
  }
  /** As many as the head count gives, where somebody who is only away for a moment counts. With another number of them every tag comes down. */
  private countDoors(): void {
    if (this._phase !== 'lobby' || this.isStarting) return;
    const { length } = this.players();
    const wanted = floorsFor(length);
    // While it counts nobody's tag falls because of one more or one less, as long as they fit
    const stays = this.lift.leaves !== null && Math.abs(wanted - this.doors) <= 1 && length <= this.doors * TEAM.crews.length;
    const doors = stays ? this.doors : wanted;
    const isNews = doors !== this.doors;
    if (isNews) {
      this.doors = doors;
      this.pulled = null;
    }
    // Behind a single door there is nothing to choose
    for (const p of this.people.values()) if (isNews || p.watch || doors === 1 || (p.seat ?? 0) >= doors) p.seat = doors === 1 && !p.watch && !this.isLeaving(p) ? 0 : null;
    if (isNews) this.tellLobby();
  }
  private sit(person: Person, to: number): void {
    if (this._phase !== 'lobby' || person.watch || this.doors === 1) return;
    const move = moveTo(this.tags(), this.doors, person.id, to);
    if (!move) return;
    if (move.gives) this.people.get(move.gives.id)!.seat = move.gives.to;
    person.seat = to;
    this.peopleMoved();
  }
  private take(seats: ReadonlyMap<number, number>): void {
    for (const [id, seat] of seats) this.people.get(id)!.seat = seat;
    this.peopleMoved();
  }
  /** The dice of the lever; with a secret in them, or a client could know what is coming. */
  private rollOf(salt: number): Rng {
    return createRng(deriveSeed(this.gameSeed, salt, ...lettersOf(this.secret)));
  }
  private pullLever(person: Person): void {
    if (this._phase !== 'lobby' || this.doors === 1 || this.lift.leaves !== null || this.time < this.mixEnds || !this.mayCall(person)) return;
    if (!this.dials.take(this.time)) return this.tellLobby([person.id]);
    const n = (this.pulled?.n ?? 0) + 1;
    this.take(mixed(this.tags(), this.doors, this.rollOf(0x3170 + n)));
    this.pulled = { n, at: this.time, by: person.id };
    this.tellPeople();
    this.tellLobby();
  }
  /** The lift has been called: whoever hangs nowhere is dealt out, so that the first game of a day is one press. */
  private dealRest(): void {
    const tags = this.tags();
    if (tags.some((p) => p.seat === null)) this.take(dealt(tags, this.doors, this.rollOf(0x3100)));
  }
  private mayCall(person: Person): boolean {
    if (person.id === this.host) return true;
    // Whoever has called it may think better of it
    if (this.lift.leaves !== null && person.id === this.starter) return true;
    return isOpen(this.lift, this.time) && this.isAtDoors(person);
  }
  /** Has just set out for the studio. Whoever is still here after that has not gone. */
  private isGoingUp({ goesUp }: Person): boolean {
    return this._phase === 'lobby' && this.time - goesUp < TEAM.lift.upMs;
  }
  /** Real people for whom the chosen game is: owls play the word game like anybody else. */
  private isPlaying(person: Person): boolean {
    return person.here && person.bot === null && !this.isGoingUp(person) && (!person.watch || this.dialled.game !== 'night');
  }
  private isAtDoors(person: Person): boolean {
    return this.isPlaying(person) && person.at === LOBBY && person.stillSince - this.downAt > TEAM.comeOutMs && within(person, LOBBY_OBJECTS.lift.zone);
  }
  /** Whoever is down here and could come along. */
  private waiting(): { readonly bot: boolean; readonly watch: boolean }[] {
    return this.everybody().filter((p) => p.here && !this.isGoingUp(p) && !this.isLeaving(p)).map((p) => ({ bot: p.bot !== null, watch: p.watch }));
  }
  /** After every step and whenever time has passed: it counts, it opens to the others, it leaves. */
  private stepLift(): void {
    if (this._phase !== 'lobby') return;
    // Somebody has gone, and there is nobody left to vote with
    if (this.dialled.game === 'roof' && !this.mayVote) {
      this.dialled = this._record.lift ?? NEW_LIFT;
      // It was counting for the roof, and for nothing else
      this.lift = STILL;
    }
    const { host, lift: before } = this;
    const others = this.real().filter((p) => this.isPlaying(p) && p.id !== host);
    const next = stepLift(before, {
      now: this.time, ready: canLeave(this.dialled.game, this.waiting()), others: others.length, atDoors: others.filter((p) => this.isAtDoors(p)).length,
    });
    const open = isOpen(next, this.time);
    const isNews = open !== this.toldOpen || this.isLongSitting !== this.toldRest || next.leaves !== before.leaves || JSON.stringify([this.dialled.game, this.roofNow]) !== this.toldRoof;
    this.lift = next;
    this.toldOpen = open;
    this.noteRest();
    if (before.leaves !== null && next.leaves === null) this.countDoors();
    if (next.leaves !== null && this.time >= next.leaves) return this.leave();
    if (isNews) this.tellLobby();
  }
  private leave(): void {
    const { game, nights } = this.dialled;
    this.isStarting = game === 'night';
    this.lift = STILL;
    if (game === 'roof') {
      // Nobody's usual game: the next evening the lift is set to what it was
      this.dialled = this._record.lift ?? NEW_LIFT;
      for (const p of this.real()) if (this.isGoingUp(p)) this.remove(p);
      return this.climb();
    }
    this.remember(liftCalled(this._record, this.dialled));
    if (game === 'night') {
      // Whoever is on the way up to the studio has gone, though their line may not have broken yet
      for (const p of this.real()) if (this.isGoingUp(p)) this.remove(p);
      return this.start(this.starter, nights);
    }
    // Whoever is nobody to the building cannot be known again upstairs either
    this._caller = this.people.get(this.starter)?.who ?? this._caller;
    // The studio is another page: they go there by themselves, and nobody keeps their place down here
    for (const p of this.real()) if (p.here) p.goesUp = this.time;
    this.send(this.hereIds(), { t: 'up' });
    this.tellLobby();
  }
  private get liftNow(): LiftNow {
    const { leaves } = this.lift;
    return { ...this.dialled, roof: this.roofNow, ...(leaves === null ? {} : { leaves, by: this.starter }), ...(isOpen(this.lift, this.time) ? { open: true as const } : {}), ...(this.isLongSitting ? { rest: true as const } : {}), ...(this.studio.n > 0 ? { studio: this.studio } : {}) };
  }
  private get roofNow(): NonNullable<LiftNow['roof']> {
    return { games: this._record.flag?.games ?? 0, due: this.mayVote };
  }

  // --- The flag -------------------------------------------------------------------------

  /** Everybody real who is here, once each, however many tabs they have. */
  private folk(): readonly Standing[] {
    const holder = holderOf(this._record.flag)?.n;
    const seen = new Map<string | number, Standing>();
    for (const p of this.real()) {
      if (this.isGoingUp(p)) continue;
      const n = numberOf(this._record, p);
      const self = n ?? p.who ?? `${p.id}`;
      const first = seen.get(self);
      seen.set(self, first ? { ...first, here: first.here || p.here } : { id: p.id, here: p.here, known: n !== null, holds: n !== null && n === holder });
    }
    return [...seen.values()];
  }
  /** Where somebody stands: where their first tab does. */
  private standOf(person: Person): number {
    const n = numberOf(this._record, person);
    return this.real().find((p) => p === person || (n !== null ? numberOf(this._record, p) === n : person.who !== null && p.who === person.who))!.id;
  }
  /** By the evening that is on here, which may have begun before midnight. */
  get isVoteDue(): boolean {
    return isDue(this._record.flag, this.tonight);
  }
  /** A vote is due. With too few people here the lift says so itself, unless more of them would not help. */
  private get mayVote(): boolean {
    if (!this.isVoteDue) return false;
    const folk = this.folk().filter((p) => p.here);
    return folk.length < FLAG.people ? this._phase === 'lobby' : enoughFor(folk);
  }
  /** Everybody goes up to the roof, or is there already. */
  private climb(): void {
    if (!enoughFor(this.folk().filter((p) => p.here))) return this.tellLobby();
    this._phase = 'roof';
    this.vote = new RoofVote(this.time);
    this.line = null;
    this.tellPeople();
    this.tellRoof();
  }
  private throwDart(person: Person, at: number): void {
    if (this._phase !== 'roof') return;
    const { vote } = this;
    if (!vote!.throwAt(this.standOf(person), at, this.time, this.folk())) return;
    this.afterRoof();
  }
  /** `isNews`: somebody has come. */
  private stepRoof(isNews = false): void {
    if (this._phase !== 'roof') return;
    const vote = this.vote!;
    if (vote.stage === 'done') {
      if (this.time >= vote.ends) return this.toLobby();
    } else if (vote.step(this.time, this.folk())) return this.afterRoof();
    if (isNews) this.tellRoof();
  }
  private afterRoof(): void {
    const vote = this.vote!;
    if (vote.stage === 'off') return this.toLobby();
    if (vote.stage !== 'done') return this.tellRoof();
    const winner = this.people.get(vote.winner!)!;
    const n = numberOf(this._record, winner)!;
    const why = freshestTitle(this._record, n);
    // Whoever had it is still marked as they were when the darts flew
    const stand = this.standing();
    this.remember({ ...this._record, flag: handedTo(this._record.flag, { n, name: winner.name, look: winner.look, ...(winner.wear ? { wear: winner.wear } : {}), from: this.tonight, darts: vote.dartsOn(winner.id), ...(why ? { why } : {}) }) });
    this.stood = stand;
    this.tellPeople();
    this.tellRoof();
    this.tellHouse();
  }
  /** Who stood there and as what, once it is over: a new holder must not turn into the old one. */
  private stood: ReturnType<Room['standing']> | null = null;
  private standing(): readonly (readonly [id: number, is: 0 | 1 | 2])[] {
    return this.stood ?? this.folk().map((p) => [p.id, p.holds ? 2 : canHave(p) ? 1 : 0] as const);
  }
  private tellRoof(to: readonly Person[] = this.real().filter((p) => p.here)): void {
    const { stage, ends, darts, tied, judge, winner } = this.vote!;
    const flag = stage === 'done' ? signOf(this._record.flag) : null;
    // By person and not by tab: the one they stand there with may be long closed
    const away = this.folk().filter((p) => !p.here).map((p) => p.id);
    for (const person of to) {
      this.send([person.id], {
        t: 'roof', now: this.time, stage: stage as 'throw', ends, me: this.standOf(person), stand: this.standing(), darts: darts.map(({ by, at }) => [by, at] as const),
        ...(stage === 'tie' ? { tied, judge: judge! } : {}), ...(winner !== null ? { winner } : {}), ...(flag ? { flag } : {}), ...(away.length > 0 ? { away } : {}),
      });
    }
  }

  /** Who called the lift up to the studio last: for the studio, where they start. Not for any message. */
  get caller(): string | null {
    return this._caller;
  }
  get hasStudioGuests(): boolean {
    return this.studio.n > 0;
  }
  /** Who is up in the studio of this building, from the studio itself. */
  seeStudio(studio: Studio): void {
    if (studio.n === this.studio.n && studio.live === this.studio.live) return;
    this.studio = studio;
    if (this._phase === 'lobby') this.tellLobby();
  }

  private hangUp(): void {
    if (!this.line) return;
    this.line = null;
    this.tellLobby();
  }
  /** Who called, up to how many people, and when the next of them comes. */
  private line: { readonly by: number; readonly to: number; readonly next: number; readonly isAnswered: boolean } | null = null;

  /** Coming to stand there lifts it, but sends nobody home; walking away before somebody picks up hangs up. */
  private stepIntercom(): void {
    const there = this.real().filter((p) => p.here && p.at === LOBBY && !p.watch && within(p, LOBBY_OBJECTS.intercom.zone));
    if (this.line && !this.line.isAnswered && !there.some((p) => p.id === this.line!.by)) this.hangUp();
    for (const p of there) {
      if (p.walking || p.fresh || this.atIntercom.has(p.id)) continue;
      this.atIntercom.add(p.id);
      if (!this.line && !this.players().some((o) => o.bot !== null)) this.buzz(p);
    }
    for (const id of this.atIntercom) if (!there.some((p) => p.id === id)) this.atIntercom.delete(id);
    if (!this.line || this.time < this.line.next) return;
    const people = this.players().filter((p) => p.here || p.bot !== null).length + 1;
    this.crew = Math.min(this.line.to, people);
    this.line = people >= this.line.to ? null : { ...this.line, next: this.time + TEAM.bots.line.nextMs, isAnswered: true };
    this.muster();
    this.tellLobby();
  }
  private readonly atIntercom = new Set<number>();

  private muster(leaving = false): void {
    if (this._phase !== 'lobby') return;
    const players = this.players();
    const bots = players.filter((p) => p.bot !== null).sort((a, b) => a.bot! - b.bot!);
    const wanted = Math.max(0, this.crew - players.filter((p) => p.bot === null && (p.here || !leaving)).length);
    // The last one who came is the first to go
    for (const bot of bots.slice(wanted)) this.strollers.get(bot.id)!.leave(bot);
    const taken = new Set(this.everybody().map((p) => p.bot));
    for (let count = bots.length, n = 0; count < wanted; n++) {
      if (taken.has(n)) continue;
      this.call(n, count - bots.length);
      count += 1;
    }
    if (bots.length !== wanted) this.peopleMoved();
  }

  /** Number `n` of the co-workers comes out of the lift. `index`: among those who come together. */
  private call(n: number, index: number): void {
    const id = this.nextId++;
    const name = nameOf(n);
    const person = somebody({ id, key: '', who: null, bot: n, name, wear: undefined, card: undefined, ...clothesOf(name), watch: false, watchNext: false, shy: false }, this.time);
    this.people.set(id, person);
    this.put(person, LOBBY, LOBBY_DOOR, index);
    this.takeUp(person, 300 + index * 450);
  }

  /** They have nothing to do but to be in the lobby, `wait` milliseconds from now on. */
  private takeUp(person: Person, wait: number): void {
    this.strollers.set(person.id, new Stroller(this.strollSeed(person, this.round), person, this.time, wait));
  }

  private get secret(): string {
    return (this.eveningSecret ??= this.newKey?.() ?? '');
  }
  /** Where they sit down in the lobby can be seen by everybody, so it must not tell the seed of the room. */
  private strollSeed({ id, bot }: Pick<Person, 'id' | 'bot'>, from: number): number {
    return deriveSeed(STROLL_SALT, bot!, id, from, this.seed, ...lettersOf(this.secret));
  }

  /** Time in which the building would have been asleep without them. When the day's share is used up they go home. */
  private countAlone(ms: number): void {
    this.alone += Math.max(0, ms);
    if (this.alone < MINUTE_MS) return;
    this.alone -= MINUTE_MS;
    this.remember(oneMoreAlone(this._record, this.day));
    if (this.crewIsHome) this.sendHome();
  }
  private get crewIsHome(): boolean {
    return minutesAlone(this._record, this.day) >= TEAM.bots.alone.minutes;
  }
  private sendHome(): void {
    if (this.crew === 0) return;
    this.crew = 0;
    this.line = null;
    this.muster();
    this.tellLobby();
  }

  private stroll(seconds: number): void {
    if (this.strollers.size === 0) return;
    const { awake } = this;
    if (awake && this.settled) for (const s of this.strollers.values()) s.stir(this.time);
    this.settled = !awake;
    for (const [id, stroller] of [...this.strollers]) {
      // With a step of the one before the lifts may have left
      if (this.strollers.get(id) !== stroller) continue;
      const person = this.people.get(id)!;
      const people = this.players().filter((p) => p !== person && p.here).map((p): Someone => ({
        id: p.id, at: p, goal: this.strollers.get(p.id)?.goal ?? p, real: p.bot === null, stands: !p.walking && !p.fresh,
      }));
      const step = stroller.step(id, person, {
        now: this.time, seconds, awake, people, pager: this.fun.pager, tired: this.handed >= TEAM.bots.pager.passes, slices: this.fun.slices, bellGone: this.fun.bell > this.time, said: this.said,
      });
      if (step) this.move(person, step, step.w);
      if (stroller.gone) this.remove(person);
    }
  }

  /** The lifts are here: whoever was on the way out is gone, and the others get a head for the game. */
  private giveMinds(): void {
    for (const [id, stroller] of [...this.strollers]) if (stroller.leaving) this.remove(this.people.get(id)!);
    this.strollers.clear();
    this.minds.clear();
    this.salt = this.everybody().some((p) => p.bot !== null) ? (this.newKey?.() ?? '') : '';
    for (const { id, bot, name } of this.everybody()) {
      if (bot === null) continue;
      const line: Transport = { send: (message) => { if (message.t !== 'hello') this.handle(id, message); }, onMessage: () => {}, onClose: () => {}, close: () => {} };
      const dice = (kind: number): number => deriveSeed(kind, bot, this.gameSeed, ...lettersOf(this.salt));
      // Two seeds that say nothing about each other: how somebody works can be watched, what they are up to must not follow from it
      const mind = new TeamBot(line, name, false, skillOf(deriveSeed(SKILL_SALT, this.seed, ...lettersOf(this.secret)), bot), dice(MIND_SALT), null, dice(WHIM_SALT));
      mind.id = id;
      this.minds.set(id, mind);
    }
  }

  private get gameSeed(): number {
    return deriveSeed(this.seed, this.round);
  }

  private start(by: number, nights: number): void {
    // Whoever is away right now watches this one, if they come back at all.
    this.muster(true);
    const players = this.players().filter((p) => p.here);
    if (players.length < TEAM.minPlayers || players.every((p) => p.bot !== null)) {
      this.isStarting = false;
      this.countDoors();
      return this.note(this.people.get(this.host)!, 'too-few');
    }
    this.round += 1;
    this.starter = by;
    this.cut = null;
    this.news = {};
    this.twist = this.twistNow;
    this.losses = [];
    this.lit = false;
    this.nights = nights;
    this.night = 0;
    this.result = null;
    const { doors, seats } = finalSeats(this.tags(players), this.doors, this.rollOf(0x1f7));
    this.doors = doors;
    this.floors = Array.from({ length: doors }, (_, i) => new Floor(i, this.setting));
    for (const floor of this.floors) floor.isAdopted = (p) => !this.isBound(p);
    this.pager = null;
    this.toldBrief = '';
    for (const p of this.people.values()) {
      Object.assign(p, { stats: noStats(), own: null, energy: 1, home: null, accuses: null, hadSay: false, eyes: null, ...emptyHands(this.time), wasCat: false, watch: p.watchNext || !p.here });
    }
    this.giveMinds();
    for (const p of this.people.values()) {
      if (seats.has(p.id)) p.home = p.seat = seats.get(p.id)!;
      else if ((p.seat ?? 0) >= doors) p.seat = null;
      p.past = pastWith(p.past, p.home);
    }
    this.gameStarts();
    // The doors close: whoever has the phone now keeps it for the round. A co-worker with the phone in hand is no news
    this.pager = this.players().find((p) => p.id === this.fun.pager?.by && p.bot === null)?.id ?? null;
    this.fun = NEW_FUN;
    this._phase = 'draw';
    this.isStarting = false;
    this.ends = this.time + TEAM.drawMs;
    this.tellPeople();
    this.tellDraw();
  }

  /** The one place where a game begins for these people: whatever has to happen to them then is called from here. */
  private gameStarts(): void {
    this.holdFaces();
    this.sitting = { ...this.sitting, since: this.sitting.since ?? this.time };
  }

  private toLobby(): void {
    this._phase = 'lobby';
    this.downAt = this.time;
    this.vote = this.stood = null;
    this.lift = STILL;
    this.line = null;
    this.fun = NEW_FUN;
    this.pager = null;
    this.said = new Set();
    this.handed = 0;
    this.floors = [];
    this.result = null;
    this.blackout = null;
    this.night = 0;
    // Everybody comes out of their own lift again
    const doors = lobbyDoors(this.doors);
    const out = new Map<number | null, number>();
    for (const p of this.people.values()) {
      const door = p.seat === null ? undefined : doors[p.seat];
      const index = out.get(p.seat) ?? 0;
      out.set(p.seat, index + 1);
      Object.assign(p, { watch: p.watchNext, home: null, ride: null, energy: 1, ...emptyHands(this.time) });
      this.put(p, LOBBY, door ? { x: door.x, y: 37 } : LOBBY_ROOM.start, index);
    }
    this.minds.clear();
    this.lastWord = this.time;
    for (const p of this.people.values()) if (p.bot !== null) this.takeUp(p, 800 + (p.bot % 12) * 600);
    // Whoever fills up for those who have left counts, before a door is taken away
    this.muster();
    this.countDoors();
    this.tellPeople();
    this.tellLobby();
    for (const p of this.people.values()) this.tellPlace(p);
    this.tellFun();
  }

  // --- What there is to do while waiting ----------------------------------------------

  /** Everybody who can play down here. Whoever is in a lift is out of reach. */
  private walkers(): Walker[] {
    return this.players().filter((p) => p.here && p.at === LOBBY)
      // A page that has gone to sleep in the middle of a step does not walk for ever
      .map((p) => ({ id: p.id, at: p, walking: p.walking && this.time - p.movedAt <= TEAM.walk.staleMs, still: p.stillSince, fresh: p.fresh, bot: p.bot !== null }));
  }

  /** After every step, and when the time for something has come. */
  private playFun(): void {
    if (this._phase !== 'lobby') return;
    this.stepIntercom();
    const before = toldOf(this.fun);
    const { pager: held } = this.fun;
    this.fun = stepFun(this.fun, this.walkers(), this.time);
    const { pager } = this.fun;
    if (pager?.since !== held?.since) this.handed = pager && [pager.by, pager.from].every((id) => id !== null && this.people.get(id)?.bot != null) ? this.handed + 1 : 0;
    if (JSON.stringify(toldOf(this.fun)) !== JSON.stringify(before)) this.tellFun();
    this.stepLift();
  }

  /** Onto the vacuum cleaner, or down again. While the lift counts nobody gets on: everybody walks to their door. */
  private hop(person: Person, on: boolean): void {
    if (this._phase !== 'lobby') return;
    const walker = this.walkers().find((p) => p.id === person.id);
    if (!walker || (on ? this.lift.leaves !== null : this.fun.robot?.by !== person.id)) return;
    this.setFun(on ? hopOn(this.fun, walker, this.time) : hopOff(this.fun, this.time));
    // What they have got down beside is theirs to use now
    this.playFun();
  }
  private setFun(next: FunState): void {
    if (next === this.fun) return;
    this.fun = next;
    this.tellFun();
  }

  private tellFun(to: readonly number[] = this.hereIds()): void {
    this.send(to, { t: 'fun', now: this.time, ...toldOf(this.fun) });
  }

  // --- Moving around -------------------------------------------------------------

  private boxOf(at: Place): Box {
    if (at === LOBBY) return LOBBY_ROOM.floor;
    return at === BASEMENT ? BASEMENT_ROOM.floor : this.setting.room.floor;
  }

  private put(person: Person, at: Place, around: Point, index = 0): void {
    person.at = at;
    const { x, y } = clampToBox(spotAround(around, index), this.boxOf(at));
    person.x = x;
    person.y = y;
    person.walking = false;
    person.fresh = true;
    person.meets = null;
    person.movedAt = person.stillSince = this.time;
    this.toldDots.delete(at);
    this.dirty = true;
  }

  private speedOf(person: Person): number {
    if (person.watch) return TEAM.walk.catSpeed;
    if (person.at === LOBBY) return LOBBY_WALK.speed * hasteOf(this.fun, person.id, this.time);
    const { speed, tiredFactor } = this.floors[person.at]?.config?.walk ?? HALL_WALK;
    return speed * (tiredFactor + (1 - tiredFactor) * person.energy) * (person.rides ? chairPace(person.roll, this.time) : 1) * paceWith(person.hands, person.gotFrom === null ? null : this.time - person.handsSince);
  }

  private refill(seconds: number): void {
    const { tolerance, savedMs } = TEAM.walk;
    for (const p of this.people.values()) {
      const perSecond = this.speedOf(p) * tolerance;
      p.allowance = Math.min((perSecond * savedMs) / 1000, p.allowance + perSecond * seconds);
    }
  }

  /** The client says where it is; the room lets it go as far as legs could have carried it. */
  private move(person: Person, to: Point, walking: boolean): void {
    if (person.at === RIDING) return;
    if (this._phase !== 'lobby' && this._phase !== 'night' && !(this._phase === 'morning' && !person.watch)) return;
    const from = { x: person.x, y: person.y };
    const goal = clampToBox(to, this.boxOf(person.at));
    const length = distance(person, goal);
    const share = length <= person.allowance ? 1 : person.allowance / length;
    person.x += (goal.x - person.x) * share;
    person.y += (goal.y - person.y) * share;
    person.allowance -= length * share;
    if (person.rides) this.rollOn(person, from);
    person.stats.walked += length * share;
    if (this._phase === 'night' && !person.watch) person.energy = Math.max(0, person.energy - (length * share * TEAM.energy.walk * (person.rides ? 0.3 : person.hands === null ? 1 : TEAM.energy.carrying)) / 100);
    // A client may say again where it stands; that is no step
    if (walking || length * share > 0.01) person.stillSince = this.time;
    // Clients that settle where they were put send a hair's breadth; that is no step
    if (length * share > 0.5) person.fresh = false;
    person.walking = walking;
    person.movedAt = this.time;
    this.dirty = true;
    if (person.at === LOBBY) this.playFun();
  }

  private rollOn(person: Person, from: Point): void {
    const before = person.roll.bumps;
    person.roll = roll(person.roll, from, person, this.boxOf(person.at), this.time);
    if (person.roll.bumps === before) return;
    person.stats.bumps += 1;
    this.happened.push({ at: person.at, event: { e: 'bump', by: person.id } });
  }

  /** An owl needs no lift: it is there at once. */
  private sneak(person: Person, to: Place): void {
    if (this._phase !== 'night' || to === person.at || (to !== BASEMENT && !this.floors[to])) return;
    this.put(person, to, to === BASEMENT ? BASEMENT_ROOM.elevator : OFFICE_ELEVATOR, person.id % 7);
    this.tellPlace(person);
  }

  private guestsOn(floor: number): number {
    return this.players().filter((p) => p.here && p.home !== floor && (p.ride?.to ?? p.at) === floor && this.isBound(p)).length;
  }

  /** A guest who was away finds their place taken: then it is time to go home. */
  private checkGuestPlace(person: Person): void {
    if (this._phase !== 'night' || person.at < 0 || person.watch || person.home === person.at || !this.isBound(person)) return;
    if (this.guestsOn(person.at) <= TEAM.ride.maxGuests) return;
    this.note(person, 'guests-full');
    this.sendRiding(person, person.home!);
  }

  /** Has a floor of their own to look after, so they count as a guest elsewhere. */
  private isBound({ home }: Person): boolean {
    return home !== null && this.floors[home]!.playing;
  }

  private ride(person: Person, to: Place): void {
    if (this._phase !== 'night' || person.at === RIDING || person.at === LOBBY || to === person.at) return;
    const door = person.at === BASEMENT ? BASEMENT_ROOM.elevator : OFFICE_ELEVATOR;
    if (distance(person, door) > TEAM.ride.reach + TEAM.walk.slack) return;
    if (to === BASEMENT) {
      if (!this.isDark) return this.note(person, 'basement-closed');
      person.cameFrom = person.at;
    } else {
      const floor = this.floors[to];
      if (!floor) return;
      if (to !== person.home) {
        if (!floor.playing) return this.note(person, 'floor-dark');
        if (this.isBound(person) && this.guestsOn(to) >= TEAM.ride.maxGuests) return this.note(person, 'guests-full');
        if (person.barred.includes(to)) return;
      }
    }
    // With something that is not theirs they only want to get home, and the doors have to open for it first
    if (person.loot !== null) {
      person.leaving ??= { to: person.home!, at: this.time + TEAM.guest.doorsMs };
      return;
    }
    person.stats.rides += 1;
    this.sendRiding(person, to);
  }

  private sendRiding(person: Person, to: Place): void {
    this.floors[person.at]?.goods.drop(person, this.time);
    person.leaving = null;
    this.grips.delete(person.id);
    person.ride = { to, opens: this.time + TEAM.ride.ms };
    person.at = RIDING;
    person.meets = null;
    person.walking = false;
    this.tellPlace(person);
  }

  private stepRides(): void {
    for (const p of this.people.values()) {
      if (!p.ride || this.time < p.ride.opens) continue;
      const { to } = p.ride;
      p.ride = null;
      if (to === BASEMENT && !this.isDark) this.leaveBasement(p);
      else if (to >= 0 && to !== p.home && !this.floors[to]!.playing) this.sendRiding(p, p.home!);
      else {
        this.put(p, to, to === BASEMENT ? BASEMENT_ROOM.elevator : OFFICE_ELEVATOR, p.id % 5);
        if (to >= 0 && to !== p.home) p.stats.visits += 1;
        if (p.loot !== null) this.unload(p);
        this.tellPlace(p);
      }
    }
  }

  /** Back to where they came from, unless that floor went dark or filled up in the meantime. */
  private leaveBasement(person: Person): void {
    const from = this.floors[person.cameFrom];
    const free = !this.isBound(person) || this.guestsOn(person.cameFrom) < TEAM.ride.maxGuests;
    this.sendRiding(person, from?.playing && free ? person.cameFrom : person.home!);
  }

  // --- The night -----------------------------------------------------------------

  private membersOf(floor: number): Person[] {
    return this.players().filter((p) => p.home === floor && p.here);
  }

  /** How many of a floor's crew are there, or have been gone for less than `graceMs`. */
  private countCrew(floor: number, graceMs: number): number {
    return this.players().filter((p) => p.home === floor && (p.here || this.time - p.leftAt < graceMs)).length;
  }

  private startNight(): void {
    // With every player gone there is no night to play; `checkLonely` sees to it that this ends.
    if (!this.players().some((p) => p.here && p.bot === null)) return;
    if (this.night > 0) this.losses.push({ night: this.night, mercy: this.mercy, losses: this.floors.flatMap((f) => (f.loss === null ? [] : [f.loss])) });
    this.night += 1;
    this._phase = 'night';
    this.nightStart = this.time;
    this.visits.clear();
    this.thefts = [];
    this.grips.clear();
    this.friendly.clear();
    this.mercy = mercyAfter(this.losses, this.floors.length, this.nights) * (this.twist === 'quiet' ? TEAM.quietWeekCost : 1);
    for (const floor of this.floors) {
      floor.helpUntil = 0;
      floor.loss = null;
      if (!floor.alive) continue;
      // A floor whose whole crew has lost the connection sleeps through the night: unharmed,
      // but it has not seen it through either.
      if (this.membersOf(floor.index).length === 0) {
        floor.slept += 1;
        continue;
      }
      // Reloading the page at the right moment must not buy an easier night.
      const people = this.countCrew(floor.index, TEAM.crewGraceMs);
      floor.begin(planTeamNight(this.setting, { seed: this.gameSeed, night: this.night, of: this.nights, people, meter: floor.meter, perks: [], mercy: this.mercy, twist: surpriseOf(this.twist) }), this.time, people);
      this.hideCat(floor);
    }
    if (this.twist === 'blackout') this.blackout = { night: this.night, ends: null, at: 0, lit: 0, over: false };
    else if (this.night === 1) this.blackout = { night: blackoutNight(this.setting, this.gameSeed, this.nights), ends: null, at: 0, lit: 0, over: false };
    if (this.blackout?.night === this.night) {
      const plan = this.floors.find((f) => f.game)?.game?.plan;
      // Every night at another hour, where there is more than one
      if (plan) this.blackout.at = blackoutMoment(this.twist === 'blackout' ? deriveSeed(this.gameSeed, this.night) : this.gameSeed, plan);
      else this.blackout.over = true;
    }
    const seats = this.floors.map(() => 0);
    const crews = this.floors.map(({ index }) => [...this.people.values()].filter((p) => p.home === index).length);
    for (const p of this.people.values()) {
      p.energy = 1;
      Object.assign(p, emptyHands(this.time));
      if (p.home !== null) this.put(p, p.home, lineUp(this.setting.room.start, seats[p.home]!++, crews[p.home]!));
      else if (p.at < 0) this.put(p, 0, OFFICE_ELEVATOR, p.id % 7);
    }
    this.toldBrief = this.toldUrgent = '';
    for (const p of this.people.values()) {
      if (!p.here) continue;
      this.tellNight(p);
      this.tellPlace(p);
      if (p.home !== null && !this.floors[p.home]!.playing) this.note(p, 'roving');
    }
  }

  /** At the start of a night one of a floor's own people may become its cat. */
  private hideCat(floor: Floor): void {
    const crew = this.membersOf(floor.index);
    if (!this.cats || crew.length < TEAM.cat.minCrew) return;
    const salt = [...crew.flatMap((p) => (p.bot === null ? [p.key] : [])), ...(this.salt ? [this.salt] : [])].join();
    const id = pickCat(crew, this.gameSeed, this.night, floor.index, salt, this.twist === 'cat');
    const cat = id === null ? undefined : this.people.get(id);
    if (cat) cat.wasCat = true;
    floor.cats = new CatNight(cat ? { id: cat.id, name: cat.name } : null, cat ? null : pickStray(this.gameSeed, this.night, floor.index, salt, CONFIG.hoursPerNight * HOUR_MS));
  }

  /** Answered only when it worked, and only to the cat. Whoever is not entitled to a prank hears nothing. */
  private prank(person: Person, { k, station }: Extract<ClientMessage, { t: 'prank' }>): void {
    const floor = person.home === null || person.at !== person.home ? undefined : this.floors[person.home];
    if (this._phase !== 'night' || person.watch || !floor?.prank(person, k, station, this.time)) return;
    this.send([person.id], { t: 'pranks', done: [...floor.cats!.done] });
  }

  private stepNight(): void {
    this.stepRides();
    this.stepEnergy();
    this.stepBlackout();
    for (const floor of this.floors) {
      if (!floor.playing) continue;
      const events: RoomEvent[] = [];
      floor.goods.isLooting = (p) => this.mayLoot(p, floor) && floor.goods.lootAt(p, this.time) !== null;
      floor.step(this.on(floor.index), this.countCrew(floor.index, TEAM.absentMs), this.time, events, this.owlsOn(floor.index));
      this.stepGuests(floor, events);
      for (const { to, event } of floor.goods.whispers.splice(0)) this.send([to], { t: 's', now: this.time, at: floor.index, ev: [event] });
      this.tell(floor.index, events);
    }
    this.settleBills();
    if (!this.floors.some((f) => f.playing)) this.endNight();
  }

  /** Everybody on a floor who could do something there. */
  private on(place: Place): Person[] {
    return this.players().filter((p) => p.at === place);
  }

  private stepEnergy(): void {
    const seconds = TEAM.stepMs / 1000;
    for (const p of this.players()) {
      const config = this.floors[p.at]?.config ?? this.floors[p.home!]?.config;
      const gloomy = this.floors[p.at]?.goods.isGloomy(this.time) ? TEAM.guest.gloom : 1;
      if (p.here && config) p.energy = Math.max(0, p.energy - (seconds * gloomy) / config.energy.drainSeconds);
    }
  }

  private owlsOn(place: Place): Person[] {
    return this.everybody().filter((p) => p.watch && p.here && p.at === place);
  }

  private act(person: Person, { id, a, early }: Extract<ClientMessage, { t: 'act' }>): void {
    const floor = this.floors[person.at];
    if (this._phase !== 'night' || person.watch || !floor) return;
    const events: RoomEvent[] = [];
    const verdict = floor.act(person, id, a, this.on(floor.index), this.countCrew(floor.index, TEAM.absentMs), events, early);
    if (verdict) this.send([person.id], { t: 'answer', id, ...verdict });
    if (verdict?.r === 'late') this.note(person, 'late');
    this.tell(floor.index, events);
    this.settleBills();
    this.dirty = true;
  }

  /** Passes on what happened on a floor, and deals with its fall. */
  private tell(floor: number, events: readonly RoomEvent[]): void {
    for (const event of events) {
      this.happened.push({ at: event.e === 'fell' ? null : floor, event });
      if (event.e === 'fell') this.onFall(floor);
    }
  }

  /** Points or light have gone from a floor: how much, why, and where to show it. */
  private tellLoss(floor: number, of: Loss['of'], n: number, why: Loss['why'], { x, y }: Point, more: Partial<Pick<Loss, 'thing' | 'floor'>> = {}): void {
    if (n > 0 && (of === 'score' || this.floors[floor]!.playing)) this.happened.push({ at: floor, event: { e: 'loss', of, n, why, x: Math.round(x), y: Math.round(y), ...more } });
  }

  private onFall(floor: number): void {
    for (const p of this.on(floor)) {
      if (p.home === floor) {
        this.note(p, 'roving');
        this.tellPlace(p);
      } else if (this.isBound(p)) {
        this.note(p, 'help-over');
        this.sendRiding(p, p.home!);
      } else {
        this.tellPlace(p);
      }
    }
  }

  /** Nobody has done anything for a while: an empty office does not have to be simulated. */
  private nodOff(): void {
    for (const floor of this.floors) floor.finish(false);
    for (const p of this.people.values()) p.ride = null;
    this.finish(true);
    for (const p of this.people.values()) this.note(p, 'asleep');
  }

  /** Whoever has called the lifts calls it a day: up to the roof, as far as it went. */
  /** Who may end the running round: whoever has started it, or the host while they are away. */
  private get ender(): number {
    return this.people.get(this.starter)?.here ? this.starter : this.host;
  }

  private finishEarly(person: Person): void {
    this.cut = { by: person.name };
    for (const floor of this.floors) floor.finish(false);
    for (const p of this.people.values()) p.ride = null;
    this.finish();
  }

  private endNight(): void {
    for (const floor of this.floors) floor.finish();
    for (const p of this.people.values()) {
      p.ride = null;
      Object.assign(p, emptyHands(this.time));
      if (p.home === null && p.at < 0) this.put(p, 0, OFFICE_ELEVATOR);
    }
    this.settleThefts();
    // In a row at the front of the room: whoever does not move stands with nobody
    for (const floor of this.floors) {
      const crew = this.players().filter((p) => p.home === floor.index);
      crew.forEach((p, i) => this.put(p, floor.index, { x: 50 + (i - (crew.length - 1) / 2) * Math.min(10, 54 / crew.length), y: 74 }));
    }
    if (this.blackout?.night === this.night) this.blackout.over = true;
    const last = this.night >= this.nights || !this.floors.some((f) => f.alive);
    // Nobody goes up to the roof without having heard who it was
    if (last && !this.floors.some((f) => f.cats)) this.finish();
    else this.startMorning(last);
  }

  // --- The fuse --------------------------------------------------------------------

  private get isDark(): boolean {
    return this.blackout !== null && this.blackout.ends !== null && !this.blackout.over;
  }

  private atSwitch(floor: number): Person | undefined {
    const spot = BASEMENT_ROOM.switches[floor]!;
    return this.on(BASEMENT).find((p) => p.here && p.home === floor && distance(p, spot) <= TEAM.blackout.reach + TEAM.walk.slack);
  }

  /** By floor. One without a connected crew is excused: it must not keep the others in the dark. */
  private switchesHeld(): boolean[] {
    return this.floors.map((f) => this.atSwitch(f.index) !== undefined || this.countCrew(f.index, TEAM.absentMs) === 0);
  }

  private stepBlackout(): void {
    const { blackout } = this;
    if (!blackout || blackout.over || blackout.night !== this.night) return;
    const { limitMs, holdMs, cost } = TEAM.blackout;
    if (blackout.ends === null) {
      if (this.time < this.nightStart + blackout.at) return;
      blackout.ends = this.time + limitMs;
      this.happened.push({ at: null, event: { e: 'blackout', is: 'on', cost: 0 } });
      return;
    }
    const spare = this.floors.find((f) => f.playing && f.goods.pullFuse(this.on(f.index).filter((p) => p.here), this.time));
    if (!this.switchesHeld().every(Boolean)) blackout.lit = 0;
    else if (blackout.lit === 0) blackout.lit = this.time + holdMs;

    const solved = spare !== undefined || (blackout.lit > 0 && this.time >= blackout.lit);
    if (!solved && this.time < blackout.ends) return;
    for (const f of this.floors) {
      const person = this.atSwitch(f.index);
      if (person) person.stats.basement += 1;
    }
    blackout.over = true;
    this.lit ||= solved;
    this.happened.push({ at: null, event: { e: 'blackout', is: solved ? 'solved' : 'missed', cost: solved ? 0 : cost, ...(spare ? { floor: spare.index } : {}) } });
    if (!solved) {
      for (const floor of this.floors) {
        const events: RoomEvent[] = [];
        this.tellLoss(floor.index, 'meter', cost, 'blackout', OFFICE_ELEVATOR);
        floor.charge(cost, events);
        this.tell(floor.index, events);
      }
    }
    for (const p of this.on(BASEMENT)) this.leaveBasement(p);
  }

  // --- Guests ------------------------------------------------------------------------

  private visitOf(guest: Person, floor: number) {
    const key = `${guest.id} ${floor}`;
    const visit = this.visits.get(key) ?? { who: guest.id, to: floor, helped: 0 };
    this.visits.set(key, visit);
    return visit;
  }

  /** Guests who stand at something for long enough have it; whoever comes to stand next to a guest shows them the door. */
  private stepGuests(floor: Floor, events: RoomEvent[]): void {
    if (!floor.playing) return;
    const present = this.on(floor.index).filter((p) => p.here);
    for (const e of events) if (e.e === 'pass') this.friendly.set(pairOf(e.by, e.to), this.time);
    for (const guest of present) {
      if (guest.home === floor.index || !this.isBound(guest)) continue;
      this.visitOf(guest, floor.index);
      this.tryLoot(guest, floor);
      if (this.isGripped(guest, floor, present)) this.throwOut(guest, this.people.get(this.grips.get(guest.id)!.by)!, floor, events);
      else if (guest.leaving !== null) this.tryLeave(guest);
    }
  }

  /** There is something here for a guest to take, as far as the rules go. */
  private mayLoot(guest: Person, floor: Floor): boolean {
    return this.loot && this.isBound(guest) && guest.home !== floor.index && !guest.tried && guest.hands === null && !floor.inDanger;
  }
  private tryLoot(guest: Person, floor: Floor): void {
    if (!this.mayLoot(guest, floor) || guest.walking || guest.fresh) return;
    if (this.time - Math.max(guest.stillSince, guest.handsSince) < TEAM.guest.lootMs) return;
    const thing = floor.goods.lootAt(guest, this.time);
    // The megaphone while something rings, the fuse in the dark: they have come to help
    if (thing === null || (isTool(thing) && floor.isInUse(thing, this.isDark))) return;
    guest.tried = true;
    guest.loot = { thing, from: floor.index };
    floor.goods.take(thing, this.time);
    floor.goods.give(guest, thing, this.time);
    this.visitOf(guest, floor.index).loot = thing;
    this.dirty = true;
  }

  /** Whoever walks off from the doors has to call the lift again. */
  private tryLeave(guest: Person): void {
    if (distance(guest, OFFICE_ELEVATOR) > TEAM.ride.reach + TEAM.walk.slack) guest.leaving = null;
    else if (this.time >= guest.leaving!.at) {
      this.thefts.push({ by: guest, from: guest.loot!.from, to: guest.home!, thing: guest.loot!.thing });
      this.sendRiding(guest, guest.leaving!.to);
    }
  }

  /** At home with it: a tool can be used there for as long as the night lasts. */
  private unload(person: Person): void {
    const { thing } = person.loot!;
    if (isTool(thing) && person.at === person.home) this.floors[person.at]!.goods.keep(thing, true);
    person.loot = null;
    person.hands = null;
    person.handsSince = this.time;
  }

  /**
   * One of the floor's people has been next to a guest for long enough, with empty hands. Somebody who runs off with a thing can be
   * caught on the run. Everybody else has to be meant: whoever walks up to them and stops, and has not come for an
   * alarm that rings there.
   */
  private isGripped(guest: Person, floor: Floor, present: readonly Person[]): boolean {
    const { grabReach, grabMs, friendlyMs } = TEAM.guest;
    // Only with empty hands: whoever comes with something in them has come to hand it over
    const near = present.filter((p) => p.home === floor.index && p.hands === null && this.time - (this.friendly.get(pairOf(p.id, guest.id)) ?? -Infinity) >= friendlyMs && !floor.isHolding(p.id) && floor.brewer() !== p.id && distance(p, guest) <= grabReach);
    const held = this.grips.get(guest.id);
    const still = (p: Person): boolean => guest.loot !== null || (!p.walking && !p.fresh);
    if (held && near.some((p) => p.id === held.by && still(p))) return this.time - held.since >= grabMs;
    this.grips.delete(guest.id);
    const next = near.find((p) => still(p) && (guest.loot !== null || (this.time - p.stillSince < 4 * TEAM.stepMs && p.handsSince <= p.stillSince && !floor.ringsNear(p))));
    if (next) this.grips.set(guest.id, { by: next.id, since: this.time });
    return false;
  }

  private throwOut(guest: Person, host: Person, floor: Floor, events: RoomEvent[]): void {
    const visit = this.visitOf(guest, floor.index);
    const home = this.floors[guest.home!]!;
    const taken = visit.loot;
    const pay = (share: number): number => Math.round(floor.currentScore * share);
    if (taken !== undefined) {
      const fine = pay(TEAM.guest.fine);
      home.score -= fine;
      this.tellLoss(home.index, 'score', fine, 'caught', OFFICE_ELEVATOR, { floor: floor.index, thing: taken });
      floor.score += fine;
      this.thefts = this.thefts.filter((t) => t.by !== guest || t.from !== floor.index);
      floor.goods.giveBack(taken);
      if (isTool(taken)) home.goods.returnTool(taken, this.on(home.index), this.time);
      host.stats.grabs += 1;
      guest.loot = null;
      guest.hands = null;
    } else {
      const price = pay(TEAM.guest.rude);
      floor.score -= price;
      this.tellLoss(floor.index, 'score', price, 'rude', guest);
      guest.stats.shamed += 1;
    }
    visit.out = taken === undefined ? 'rude' : 'caught';
    visit.by = host.id;
    const out = { e: 'out', who: guest.id, by: host.id, is: visit.out, ...(taken === undefined ? {} : { thing: taken }) } as const;
    events.push(out);
    // They are in the lift before the floor hears of it, so they are told first
    this.send([guest.id], { t: 's', now: this.time, at: floor.index, ev: [out] });
    guest.barred.push(floor.index);
    this.sendRiding(guest, guest.home!);
  }

  /** What guests have done elsewhere tonight: mistakes are paid at home, and so is a part of the praise. */
  private settleBills(): void {
    for (const floor of this.floors) {
      for (const { who, cost } of floor.bills.splice(0)) {
        const events: RoomEvent[] = [];
        // On the way to the lift one is missed: who it was is nobody's business
        this.tellLoss(who.home!, 'meter', cost, 'guest', OFFICE_ELEVATOR, { floor: floor.index });
        this.floors[who.home!]!.charge(cost, events);
        this.tell(who.home!, events);
      }
      for (const { who, points } of floor.thanks.splice(0)) {
        this.floors[who.home!]!.score += Math.round(points * TEAM.guest.neighbour);
        this.visitOf(who, floor.index).helped += 1;
      }
    }
  }

  /** In the morning it is final. Only points move: the light stays where it is. */
  private settleThefts(): void {
    for (const { by, from, to, thing } of this.thefts) {
      this.news = { ...this.news, looted: { by: by.id, thing }, ...(isTool(thing) ? { stolen: thing } : {}) };
      const share = Math.round(this.floors[from]!.score * TEAM.guest.share);
      this.floors[from]!.score -= share;
      this.tellLoss(from, 'score', share, 'theft', spotOf(thing), { thing });
      this.floors[to]!.score += share;
      by.stats.loots += 1;
    }
  }

  /**
   * The hidden cat lets something disappear that a guest could have taken, while one is there to be blamed. It counts
   * as the prank that belongs to the thing, and looks like the work of a guest to everybody else.
   */
  private hide(person: Person, thing: Loot): void {
    const floor = person.home === null || person.at !== person.home ? undefined : this.floors[person.home];
    if (this._phase !== 'night' || person.watch || !floor?.playing || floor.cats?.cat?.id !== person.id) return;
    const guests = this.on(floor.index).some((p) => p.here && p.home !== floor.index && this.isBound(p));
    if (!guests || person.walking || this.time - person.stillSince < TEAM.guest.lootMs - TEAM.cat.holdSlackMs || distance(person, LOOT_SPOTS[thing]) > TEAM.guest.reach + TEAM.walk.slack) return;
    if (floor.goods.lootAt(LOOT_SPOTS[thing], this.time) !== thing) return;
    floor.goods.take(thing, this.time);
    const k = ({ cup: 'cup', file: 'fur', lamp: 'light', flower: 'fur' } as const)[thing];
    if (!floor.cats.done.includes(k)) floor.cats.done.push(k);
    this.send([person.id], { t: 'pranks', done: [...floor.cats.done] });
  }

  // --- The morning -------------------------------------------------------------------

  /** `last`: no night follows, so there is nothing to recover for and nothing to choose, only a cat to find. */
  private startMorning(last: boolean): void {
    this.morningMeters = this.floors.map((f) => f.meter);
    if (!last) for (const floor of this.floors) floor.recover();
    this._phase = 'morning';
    this.won = this.floors.map(() => null);
    this.toldPolls = [];
    this.closing = last;
    this.trials = this.floors.map((f) => this.trialOf(f));
    this.offers = this.floors.map((f) => (last || !f.alive ? [] : offerTools(this.gameSeed, this.night + 1, f.goods.owned)));
    this.polls = this.trials.map((trial, i) => {
      const opens = trial?.shows ?? this.time;
      return { opens, ends: opens + (this.offers[i]!.length > 0 ? TEAM.tools.chooseMs : 0) };
    });
    this.setNext();
    for (const p of this.people.values()) {
      p.accuses = null;
      p.hadSay = false;
      p.eyes = null;
      if (!p.here) continue;
      this.tellMorning(p);
      this.tellPlace(p);
    }
    for (const floor of this.floors) if (this.trials[floor.index]?.ends === this.time) this.settleTrial(floor, null, false);
  }

  /** Everybody goes on together, also the floors that had less to talk about. */
  private setNext(): void {
    this.next = Math.max(...this.polls.map((p) => p.ends)) + (this.closing ? 0 : TEAM.countdownMs);
  }
  /** Something was over before its time: the rest of the morning moves up. */
  private moveUp(): void {
    this.setNext();
    for (const p of this.people.values()) {
      if (!p.here) continue;
      const own = p.home === null || p.watch ? undefined : p.home;
      const trial = own === undefined ? null : this.trials[own];
      this.send([p.id], { t: 'clock', now: this.time, ...(trial ? { trial: { ends: trial.ends, shows: trial.shows } } : {}), voteEnds: own === undefined ? this.next : this.polls[own]!.ends, next: this.next });
    }
  }

  /**
   * Everybody on the floor has made up their mind: they have walked since `opened` and then stood still for a
   * while. Whoever does not move at all is waited for only so long.
   */
  private hasSettled(floor: number, opened: number): boolean {
    const { stillMs, sleepyMs, leastMs } = TEAM.vote;
    const waited = this.time - opened;
    const crew = this.membersOf(floor);
    return waited >= leastMs && crew.every((p) => !p.walking && this.time - p.stillSince >= stillMs && (p.stillSince > opened || waited >= sleepyMs));
  }

  /** People of a floor, connected or not: the lost connection of the cat is no way out for it. */
  private suspectsOf(floor: number): Person[] {
    return this.players().filter((p) => p.home === floor);
  }

  /**
   * A floor is asked when it is still standing and has enough people left to wonder about. A floor
   * that fell, shrank or saw its cat sent out only hears who it was.
   */
  private trialOf(floor: Floor): Trial | null {
    if (!floor.cats) return null;
    const { cat } = floor.cats;
    const suspects = this.suspectsOf(floor.index);
    const asked = floor.alive && suspects.length >= TEAM.cat.minCrew && (!cat || suspects.some((p) => p.id === cat.id));
    const ends = this.time + (asked ? TEAM.cat.voteMs : 0);
    return { opens: this.time, ends, shows: ends + TEAM.cat.verdictMs, verdict: null };
  }

  /**
   * A vote is where somebody comes to stand and stays for a moment: next to the one they mean, or at the coffee
   * machine for "there was no cat". From then on it is on that person, wherever either of them walks, until they
   * stand by somebody else just as long. Whom somebody was on the way to (`meets`) is whom they mean; otherwise it
   * is the nearest, or, among several around one, the one in the middle. Nobody votes for whoever comes to them.
   */
  private readStands(floor: number): void {
    let changed = false;
    const suspects = this.suspectsOf(floor);
    for (const p of this.membersOf(floor)) {
      if (p.walking || p.fresh) {
        p.hadSay = false;
        p.eyes = null;
        continue;
      }
      if (p.hadSay) continue;
      if (p.eyes === null) {
        const near = suspects.filter((q) => q !== p && distance(p, q) <= TEAM.vote.reach).sort((a, b) => distance(p, a) - distance(p, b));
        const meant = near.find((q) => q.id === p.meets?.id);
        const joined = suspects.find((q) => q !== p && q.id === near[0]?.accuses && distance(p, q) <= TEAM.vote.reach);
        const whom = meant?.id ?? (distance(p, this.setting.room.rest.front) <= TEAM.vote.machine ? NOBODY : (joined?.id ?? near[0]?.id));
        // Apart from everybody it says nothing, and changes nothing
        if (whom === undefined) p.hadSay = true;
        else p.eyes = whom;
      }
      if (p.eyes === null || this.time - p.stillSince < TEAM.vote.holdMs) continue;
      p.hadSay = true;
      p.meets = null;
      changed ||= p.accuses !== p.eyes;
      p.accuses = p.eyes;
    }
    if (changed) this.tellBallots(floor);
  }

  private tellBallots(floor: number): void {
    for (const p of this.membersOf(floor)) this.tellBallot(p);
  }

  /** Everybody can see who stands with whom. */
  private tellBallot(person: Person): void {
    const trial = this.trials[person.home!];
    if (!trial || trial.verdict) return;
    const stands = this.membersOf(person.home!).flatMap((p) => (p.accuses === null ? [] : [[p.id, p.accuses] as const]));
    this.send([person.id], { t: 'ballot', suspects: this.suspectsOf(person.home!).map((p) => p.id), stands, cast: stands.length, mine: person.accuses });
  }

  /** `asked`: the floor has voted, so the verdict counts for the meter and for everybody's numbers. */
  private settleTrial(floor: Floor, accused: number | null, asked: boolean): void {
    const { cat, done, strayed } = floor.cats!;
    const kind = verdictOn(cat?.id ?? null, done.length, accused);
    const members = this.membersOf(floor.index);
    const ballots = members.flatMap((p) => p.accuses ?? []);
    if (asked) this.bookTrial(kind, cat?.id ?? NOBODY, accused, members);
    const worth = floor.settle(kind, asked);
    const counts = [...new Set(ballots)].sort((a, b) => a - b).map((who) => [who, ballots.filter((b) => b === who).length] as const);
    const named = (id: number | null, name = ''): Named | null => {
      const p = id === null ? undefined : this.people.get(id);
      return p ? { id: p.id, name: p.name, look: p.look, ...(p.wear ? { wear: p.wear } : {}), ...(p.bot === null ? {} : { bot: true }) } : id === null || id === NOBODY ? null : { id, name, look: 'blue' };
    };
    const verdict = { t: 'verdict', k: kind, accused: named(accused), cat: named(cat?.id ?? null, cat?.name), counts, worth, points: asked && kind === 'caught' ? TEAM.cat.catchScore : 0, resident: strayed } as const;
    this.trials[floor.index]!.verdict = verdict;
    this.send(members.map((p) => p.id), verdict);
    this.dirty = true;
  }

  private bookTrial(kind: VerdictKind, truth: number, accused: number | null, voters: readonly Person[]): void {
    for (const p of voters) if (p.accuses === truth) p.stats.detective += 1;
    const cat = this.people.get(truth);
    if (cat && kind === 'caught') cat.stats.caught += 1;
    if (cat && (kind === 'wrong' || kind === 'missed')) cat.stats.paws += 1;
    const blamed = accused === null || accused === truth ? undefined : this.people.get(accused);
    if (blamed) blamed.stats.slandered += 1;
  }

  /** How many stand around each of the three things. */
  private countsOn(floor: number): number[] {
    const crew = this.membersOf(floor);
    const at = crew.map((p) => OFFER_SPOTS.map((spot, i) => ({ i, away: distance(p, spot) })).sort((a, b) => a.away - b.away)[0]!);
    return this.offers[floor]!.map((_, i) => at.filter((a) => a.i === i && a.away <= TEAM.vote.reach).length);
  }

  private stepMorning(): void {
    for (const floor of this.floors) {
      const { index } = floor;
      const trial = this.trials[index];
      if (trial && !trial.verdict) {
        this.readStands(index);
        const early = this.hasSettled(index, trial.opens);
        if (!early && this.time < trial.ends) continue;
        if (early && this.time < trial.ends) {
          trial.ends = this.time;
          trial.shows = this.time + TEAM.cat.verdictMs;
          const poll = this.polls[index]!;
          poll.ends += trial.shows - poll.opens;
          poll.opens = trial.shows;
          this.moveUp();
        }
        this.settleTrial(floor, mostSuspected(this.membersOf(index).flatMap((p) => p.accuses ?? [])), true);
      }
      this.stepPoll(floor);
    }
    if (this.time < this.next) return;
    if (this.closing) this.finish();
    else this.startNight();
  }

  /** The floor takes the tool that most of it stands around. Nobody there: it does without. */
  private stepPoll(floor: Floor): void {
    const { index } = floor;
    const poll = this.polls[index]!;
    if (this.offers[index]!.length === 0 || this.won[index] !== null || this.time < poll.opens) return;
    const counts = this.countsOn(index);
    const crew = this.membersOf(index).map((p) => p.id);
    if (this.time < poll.ends && !this.hasSettled(index, poll.opens)) {
      const told = counts.join();
      if (told !== this.toldPolls[index]) this.send(crew, { t: 'votes', counts, won: null });
      this.toldPolls[index] = told;
      return;
    }
    const won = counts.some((n) => n > 0) ? tallyVotes(counts, this.gameSeed, this.night, index) : -1;
    this.won[index] = won;
    if (won >= 0) {
      const tool = this.offers[index]![won]!;
      floor.goods.keep(tool);
      this.news = { ...this.news, chosen: { floor: index, tool } };
    }
    this.send(crew, { t: 'votes', counts, won: won < 0 ? null : won });
    if (this.time >= poll.ends) return;
    poll.ends = this.time;
    this.moveUp();
  }

  // --- The roof ----------------------------------------------------------------------

  private finish(asleep = false): void {
    const { floors } = this;
    // Every floor has to have played every night, not just to be there in the end.
    const full = this.cut === null && floors.every((f) => f.alive && f.nights === this.nights);
    if (full) for (const f of floors) f.score += TEAM.fullHouseBonus;
    // Whoever slept through a night stands behind whoever played it, however that went.
    const ahead = (a: Floor, b: Floor): boolean =>
      a.slept !== b.slept ? a.slept < b.slept : a.nights !== b.nights ? a.nights > b.nights : a.score > b.score;
    const finals: FinalFloor[] = floors.map((f) => ({
      rank: 1 + floors.filter((other) => ahead(other, f)).length, nights: f.nights, slept: f.slept, score: f.score, meter: f.meter, alive: f.alive,
    }));
    // Whoever turned up during the game for the next one watched this one.
    const titles = awardTitles(this.everybody(), this.gameSeed, floors.some((f) => f.nights > 0));
    const played = this.real().filter((p) => p.home !== null);
    // Somebody with two tabs is one person
    const solo = this.minds.size > 0 && new Set(played.map((p) => p.who ?? p.id)).size === 1;
    this.result = {
      t: 'end', building: this.building, round: this._record.rounds + 1, lit: this.lit, last: this.printed, full, asleep, ...(solo ? { solo } : {}), ...(this.cut ? { cut: this.cut } : {}), opens: this.time + TEAM.downAfterMs, news: this.news, bonus: full ? TEAM.fullHouseBonus : 0, floors: finals,
      ...(this.today ? { day: this.day } : {}), ...(this.pager !== null && this.people.has(this.pager) ? { pager: this.pager } : {}),
      people: this.everybody().map(({ id, name, look, wear, home, watch, stats, bot }) => ({
        id, name, look, ...(wear ? { wear } : {}), home, title: titles.get(id)!, ...(watch ? {} : { numbers: numbersOf(stats) }), ...(bot === null ? {} : { bot: true }),
      })),
    };
    this.printed = printedStats(this.result);
    const ids = new Map(this.everybody().flatMap((p) => (p.who === null ? [] : [[p.id, p.who] as const])));
    this.remember(bookRound(this._record, { end: this.result, ids, day: this.day, week: weekOf(this.day), evening: this.evening ?? this.day }));
    this._phase = 'end';
    this.blackout = null;
    for (const p of this.everybody()) {
      p.title = titles.get(p.id);
      const { solved, wrong, asGuest, rides, coffees, chains, blind } = p.stats;
      p.own = p.watch ? null : { solved, wrong, asGuest, rides, coffees, chains, blind };
      // Whoever is away gets the usual time to come back and see how it went.
      if (!p.here) p.leftAt = this.time;
      this.tellEnd(p);
    }
    this.tellPeople();
    this.tellHouse();
  }

  // --- Signals ------------------------------------------------------------------------

  private emote(person: Person, k: Extract<ClientMessage, { t: 'emote' }>['k']): void {
    if ((k === 'hoot') !== person.watch || this.time - person.emotedAt < TEAM.emoteEveryMs) return;
    if (this._phase === 'end' || this._phase === 'roof' || this._phase === 'morning' || person.at === RIDING) return;
    person.emotedAt = this.time;
    person.stats.emotes += 1;
    const floor = this.floors[person.at];
    if (k === 'help' && floor?.playing) floor.helpUntil = this.time + TEAM.helpMs;
    this.happened.push({ at: person.at, event: { e: 'emote', by: person.id, k: k as Emote } });
    this.dirty = true;
  }

  // --- Telling ------------------------------------------------------------------------

  private everybody(): Person[] {
    return [...this.people.values()];
  }
  private hereIds(): number[] {
    return this.everybody().filter((p) => p.here).map((p) => p.id);
  }
  private send(to: readonly number[], message: ServerMessage): void {
    // Co-workers have no line. What they know is what anybody in their place is told
    const lines = to.filter((id) => this.people.get(id)?.bot === null);
    if (lines.length > 0) this.outbox.push({ to: lines, message });
    if (lines.length < to.length) for (const id of to) this.minds.get(id)?.hear(message);
  }
  private note(person: Person, k: Notice): void {
    if (person.here) this.send([person.id], { t: 'note', k });
  }

  private listPeople(): ServerMessage {
    this.mirrorOpens = opensAt(this._record.mirror, this.moment);
    const holder = holderOf(this._record.flag)?.n;
    const people: PersonInfo[] = this.everybody().map((p) => ({ id: p.id, name: p.name, ...seenOf(p), watch: p.watch, home: p.home, ...(p.seat === null ? {} : { seat: p.seat }), here: p.here, ...(p.title ? { title: p.title } : {}), ...(this.isOwner(p) ? { owner: true as const } : {}), ...(holder !== undefined && p.bot === null && numberOf(this._record, p) === holder ? { flag: true as const } : {}), ...(heldFace(this._record.mirror, this.moment, idsOf(p)) !== null ? { held: true as const } : {}), ...(p.bot === null ? {} : { bot: true as const }), ...(this.isLeaving(p) ? { leaving: true as const } : {}) }));
    return { t: 'people', host: this.host, ...(this.came ? { came: this.came } : {}), ...(this.running ? { ender: this.ender } : {}), people };
  }
  private tellPeople(): void {
    this.peopleChanged = false;
    this.send(this.hereIds(), this.listPeople());
  }

  /** The list of people goes out with the next snapshot, however much changes until then. */
  private peopleMoved(): void {
    this.countDoors();
    this.peopleChanged = true;
    this.dirty = true;
  }

  private tellLobby(to?: readonly number[]): void {
    if (!to) this.toldStale = this.isStale;
    if (!to) this.noteRest();
    if (!to) this.toldRoof = JSON.stringify([this.dialled.game, this.roofNow]);
    this.send(to ?? this.hereIds(), { t: 'lobby', now: this.time, building: this.building, cats: this.cats, loot: this.loot, twist: this.twistNow, crew: this.crew, ...(this.line && !this.line.isAnswered ? { ringing: true } : {}), lift: this.liftNow, doors: this.doors, ...(this.pulled ? { mix: this.pulled } : {}), ...(this.toldStale ? { stale: true as const } : {}) });
  }

  private houseFor(person: Person): House {
    return { ...houseOf(this._record, person.who, this.twistNow, person.former, this.day), ...(this.mayVote ? { vote: true as const } : {}) };
  }
  private tellHouse(): void {
    this.toldVote = this.mayVote;
    // Three versions at most: for the owner, for those the building knows, and for those it does not
    const here = this.real().filter((p) => p.here);
    const isStrange = (p: Person): boolean => isStranger(this._record, p);
    for (const group of [here.filter((p) => this.isOwner(p)), here.filter((p) => !this.isOwner(p) && !isStrange(p)), here.filter((p) => !this.isOwner(p) && isStrange(p))]) {
      if (group.length > 0) this.send(group.map((p) => p.id), { t: 'house', house: this.houseFor(group[0]!) });
    }
  }

  /** Catches somebody up who has just come in, wherever the game is. */
  private greet(person: Person, back: boolean): void {
    this.send([person.id], { t: 'welcome', v: PROTOCOL, now: this.time, id: person.id, key: person.key, back, building: this.building, house: this.houseFor(person), ...(this.slow === 1 ? {} : { slow: this.slow }) });
    this.send([person.id], this.listPeople());
    this.peopleMoved();
    // Whoever has just come has to see all of it at once
    this.toldBrief = this.toldUrgent = '';
    this.toldBlackout = this.toldDark = '';
    this.toldDots.delete(person.at);
    this.dirty = true;
    switch (this._phase) {
      case 'lobby':
        this.tellLobby([person.id]);
        this.tellPlace(person);
        return this.tellFun([person.id]);
      case 'draw':
        this.tellPlace(person);
        return this.tellDraw([person.id]);
      case 'night':
        this.tellNight(person);
        return this.tellPlace(person);
      case 'morning':
        return this.tellMorning(person);
      case 'end':
        return this.tellEnd(person);
      case 'roof':
        return this.tellRoof([person]);
      case 'closed':
        return;
    }
  }

  private tellDraw(to: readonly number[] = this.hereIds()): void {
    this.send(to, { t: 'draw', now: this.time, ends: this.ends, floors: this.floors.length });
  }

  private tellNight(person: Person): void {
    const cats = person.home === null || person.watch ? null : this.floors[person.home]!.cats;
    this.send([person.id], {
      t: 'night', now: this.time, night: this.night, of: this.nights, floors: this.floors.length, starts: this.nightStart,
      ends: this.nightStart + CONFIG.hoursPerNight * HOUR_MS, hourMs: HOUR_MS, surprise: teamSurprise(this.setting, this.gameSeed, this.night, surpriseOf(this.twist)),
      cats: cats !== null, ...(cats?.cat?.id === person.id ? { pranks: [...cats.done] } : {}), ...(this.pager === null ? {} : { pager: this.pager }),
    });
  }

  private tellPlace(person: Person): void {
    if (!person.here) return;
    const floor = this.floors[person.at];
    this.send([person.id], {
      t: 'place', now: this.time, at: person.at, x: tenth(person.x), y: tenth(person.y),
      to: person.ride?.to ?? null, opens: person.ride?.opens ?? 0,
      rules: floor?.rules() ?? null, alarms: floor?.alarms() ?? [], goods: floor?.playing ? floor.goods.info(this.on(floor.index), this.time) : null, perks: [], traces: floor?.playing ? (floor.cats?.traces ?? []) : [],
    });
    this.toldGoods.delete(person.at);
    // Newcomers know nobody here yet, and the alarms above already include what just happened.
    this.toldDots.delete(person.at);
  }

  private tellMorning(person: Person): void {
    const floor = person.home === null || person.watch ? undefined : this.floors[person.home];
    const trial = floor ? this.trials[floor.index] : null;
    this.send([person.id], {
      t: 'morning', now: this.time, night: this.night, of: this.nights,
      floors: this.floors.map((f, i) => ({ meter: this.morningMeters[i]!, next: f.meter, score: f.score, alive: f.alive })),
      offer: [], tools: floor ? this.offers[floor.index]! : [], visits: this.visitsFor(),
      voteEnds: floor?.alive ? this.polls[floor.index]!.ends : Math.max(...this.polls.map((p) => p.ends)), next: this.next,
      surprise: this.closing ? null : teamSurprise(this.setting, this.gameSeed, this.night + 1, surpriseOf(this.twist)),
      ...(trial ? { trial: { ends: trial.ends, shows: trial.shows } } : {}), ...(this.closing ? { last: true as const } : {}),
    });
    if (trial?.verdict) this.send([person.id], trial.verdict);
    else if (trial && trial.ends > this.time) this.tellBallot(person);
    if (floor?.alive && !this.closing) this.send([person.id], { t: 'votes', counts: this.countsOn(floor.index), won: (this.won[floor.index] ?? -1) < 0 ? null : this.won[floor.index]! });
  }

  private visitsFor(): Visit[] {
    return [...this.visits.values()].map((v) => ({ ...v }));
  }

  private tellEnd(person: Person): void {
    if (!person.here) return;
    this.send([person.id], this.result!);
    if (person.own) this.send([person.id], { t: 'own', numbers: person.own });
  }

  private dotOf(p: Person): Dot {
    const floor = this.floors[p.at];
    const holding = floor?.isHolding(p.id) || (p.at === BASEMENT && p.home !== null && this.atSwitch(p.home) === p);
    const flags =
      (p.walking ? DOT.walking : 0) | (floor?.brewer() === p.id ? DOT.brewing : 0) | (floor?.isWaiting(p.id) ? DOT.waiting : 0) |
      (holding ? DOT.holding : 0) | (p.watch && !p.walking && !p.fresh && floor?.playing && this.time - p.stillSince >= TEAM.owl.settleMs && floor.stationNear(p, TEAM.owl.reach) ? DOT.perched : 0) | (floor?.playing && floor.goods.speaker(this.on(p.at)) === p ? DOT.speaking : 0) | (p.rides ? DOT.riding : 0) | (p.here ? 0 : DOT.away) | (p.at === LOBBY && p.fresh ? DOT.fresh : 0) | (THINGS.indexOf(p.hands) << HANDS_SHIFT);
    return [p.id, tenth(p.x), tenth(p.y), Math.round(p.energy * 100), flags];
  }

  private brief(): FloorBrief[] {
    return this.floors.map((f) => {
      const heads = this.on(f.index).filter((p) => p.here);
      return {
        meter: f.currentMeter, score: f.currentScore, alive: f.alive, heads: heads.length, guests: heads.filter((p) => p.home !== f.index).length,
        help: f.helpUntil > this.time ? f.helpUntil : 0, chain: f.chainEnds, danger: f.inDanger, rings: f.rings, lamps: f.lamps,
        who: this.everybody().filter((p) => p.here && p.at === f.index).map((p) => [p.id, coarse(p.x), !p.watch && !p.walking && !p.fresh && f.playing && (f.ringsNear(p) || f.isHolding(p.id)) ? 1 : 0] as const),
      };
    });
  }

  /** One message per place with everything new since the last one. */
  private snapshot(): void {
    this.dirty = false;
    this.lastSnapshot = this.time;
    if (this.peopleChanged) {
      this.tellPeople();
      if (this._phase === 'lobby' && this.isStale !== this.toldStale) this.tellLobby();
    }
    const groups = new Map<Place, number[]>();
    for (const p of this.people.values()) if (p.here) groups.set(p.at, [...(groups.get(p.at) ?? []), p.id]);

    const b = this.brief();
    const brief = JSON.stringify(b);
    const x = this.isDark ? { ends: this.blackout!.ends!, held: this.switchesHeld(), lit: this.blackout!.lit, down: this.everybody().filter((p) => p.here && p.at === BASEMENT).map((p) => [p.id, coarse(p.x), this.floors.findIndex((f) => this.atSwitch(f.index) === p)] as const) } : null;
    const dark = JSON.stringify(x);
    // What somebody may want to run for goes out at once, the rest a few times a second. What a trace has cost comes
    // with the trace: how long after it must not depend on anything, or people would look for a meaning in it
    const urgent = JSON.stringify(b.map((f) => [f.alive, f.help, f.chain, f.danger, f.who.map(([id]) => id)]));
    const urgentDark = JSON.stringify(x && { ...x, down: x.down.map(([id, , floor]) => [id, floor]) });
    const newBrief = this.floors.length > 0 && brief !== this.toldBrief && (urgent !== this.toldUrgent || this.happened.some((h) => h.event.e === 'trace') || this.time - this.briefAt >= TEAM.briefMs);
    const newDark = this.floors.length > 0 && dark !== this.toldBlackout && (urgentDark !== this.toldDark || this.time - this.darkAt >= TEAM.briefMs);

    for (const [at, to] of groups) {
      const p = this._phase === 'end' || this._phase === 'roof' || at === RIDING ? [] : this.everybody().filter((q) => q.at === at).map((q) => this.dotOf(q));
      const dots = JSON.stringify(p);
      const newDots = dots !== this.toldDots.get(at);
      const ev = this.happened.filter((h) => h.at === null || h.at === at).map((h) => h.event);
      const quiet = this.running && this.time - (this.toldAt.get(at) ?? -Infinity) >= QUIET_MS;
      const goods = this.floors[at]?.playing ? this.floors[at]!.goods.info(this.on(at), this.time) : null;
      const lying = JSON.stringify(goods);
      const newGoods = goods !== null && lying !== this.toldGoods.get(at);
      if (!newDots && !newBrief && !newDark && !newGoods && ev.length === 0 && !quiet) continue;
      this.toldGoods.set(at, lying);
      this.toldDots.set(at, dots);
      this.toldAt.set(at, this.time);
      this.send(to, {
        t: 's', now: this.time, at,
        ...(newDots ? { p } : {}), ...(ev.length > 0 ? { ev } : {}), ...(newBrief ? { b } : {}), ...(newDark ? { x } : {}), ...(newGoods ? { g: goods } : {}),
      });
    }
    if (newBrief) {
      this.toldBrief = brief;
      this.toldUrgent = urgent;
      this.briefAt = this.time;
    }
    if (newDark) {
      this.toldBlackout = dark;
      this.toldDark = urgentDark;
      this.darkAt = this.time;
    }
    this.happened = [];
  }

  // --- Sleeping -------------------------------------------------------------------------

  /** The room as plain data; null while a game is running, which cannot be put to sleep. */
  save(): { readonly room: SavedRoom; readonly people: ReadonlyMap<number, SavedPerson> } | null {
    if (this._phase !== 'lobby' && this._phase !== 'end') return null;
    const { seed, round, _phase: phase, sitting, evening, cats, opener: owner, nextId, result, printed, fun } = this;
    return {
      room: {
        // To the minute is near enough, and nobody's step has to be written down for it
        seed, round, phase, sitting, heardAt: Math.floor(this.heardAt / 60_000) * 60_000, evening, cats, loot: this.loot, owner, banned: [...this.banned], ...(this.bannedIds.size > 0 ? { bannedIds: [...this.bannedIds] } : {}), nextId, result, printed,
        // Where the vacuum cleaner is under its rider is known from them: not every step of theirs is a new room
        fun: { ...fun, under: fun.robot?.from ?? NEW_FUN.under }, ...(this.came ? { came: this.came } : {}), crew: this.crew, lift: this.dialled, doors: this.doors, ...(this.pulled ? { pulled: this.pulled } : {}), ...(this.pasts.size > 0 ? { pasts: [...this.pasts].map(([who, { past, round }]) => [who, past, round] as const) } : {}), ...(this.lift === STILL ? {} : { liftClock: { ...this.lift, by: this.starter } }), ...(this.studio.n > 0 ? { studio: this.studio } : {}), ...(this._caller === null ? {} : { caller: this._caller }), ...(this.eveningSecret === null ? {} : { secret: this.eveningSecret }), ...(this.alone > 0 ? { alone: Math.round(this.alone) } : {}),
        // Whoever was on the way out has left by the time anybody wakes up
        bots: this.everybody().flatMap((p) => (p.bot === null || this.isLeaving(p) ? [] : [{ id: p.id, n: p.bot, x: tenth(p.x), y: tenth(p.y), ...(p.seat === null ? {} : { seat: p.seat }), ...(p.title ? { title: p.title } : {}) }])),
      },
      people: new Map(
        this.real().map(({ id, key, who, former, name, called, title, watch, watchNext, shy, x, y, own, fresh, seat, past, ...rest }) => [id, { id, key, ...(who === null ? {} : { who }), ...(former.length > 0 ? { former } : {}), name, ...(called === undefined ? {} : { called }), ...seenOf(rest), ...(title ? { title } : {}), watch, watchNext, ...(shy ? { shy } : {}), x: tenth(x), y: tenth(y), own, ...(fresh ? { fresh } : {}), ...(seat === null ? {} : { seat }), ...(past ? { past } : {}) }]),
      ),
    };
  }

  /** Wakes a room up again with the people who are still connected. */
  static restore(saved: SavedRoom, people: readonly SavedPerson[], now: number, setting: Setting = OFFICE, record: BuildingRecord | null = null): Room {
    const room = new Room(saved.seed, now, setting, record);
    room.round = saved.round;
    room._phase = saved.phase;
    room.nextId = saved.nextId;
    room.result = saved.result;
    room.printed = saved.printed ?? [];
    room.fun = { ...NEW_FUN, ...saved.fun };
    room.came = saved.came ?? null;
    room.sitting = saved.sitting ?? room.sitting;
    room.heardAt = saved.heardAt ?? now;
    room.evening = saved.evening ?? null;
    room.cats = saved.cats ?? true;
    room.loot = saved.loot ?? true;
    room.opener = saved.owner;
    for (const key of saved.banned) room.banned.add(key);
    for (const id of saved.bannedIds ?? []) room.bannedIds.add(id);
    for (const p of people) {
      room.people.set(p.id, somebody({ who: null, wear: undefined, card: undefined, shy: false, fresh: false, ...p }, now));
    }
    const rider = room.people.get(room.fun.robot?.by ?? -1);
    if (rider) room.fun = { ...room.fun, under: { x: rider.x, y: rider.y } };
    room.crew = saved.crew ?? 0;
    room.dialled = saved.lift ?? room.dialled;
    room.doors = saved.doors ?? 1;
    room.pulled = saved.pulled ?? null;
    for (const [who, past, round] of saved.pasts ?? []) room.pasts.set(who, { past, round });
    room.studio = saved.studio ?? NOBODY_UP;
    room._caller = saved.caller ?? null;
    if (saved.liftClock) {
      // A count that was cut off is over: nobody wants to go minutes later. Whoever still sees it hears so first
      room.lift = { ...STILL, waitingSince: saved.liftClock.waitingSince };
      room.starter = saved.liftClock.by;
    }
    // That it has woken up is not a word from anybody: the co-workers stand where they stood until one comes
    room.lastWord = now - TEAM.bots.lobbyMs;
    room.settled = true;
    room.eveningSecret = saved.secret ?? null;
    room.alone = saved.alone ?? 0;
    // Whatever they have said before the sleep, they do not say again
    if (saved.bots?.length) room.said = new Set(['umbrella', 'pizza']);
    for (const { id, n, x, y, seat = null, title } of saved.bots ?? []) {
      const name = nameOf(n);
      const person = somebody({ id, key: '', who: null, bot: n, name, wear: undefined, card: undefined, title, ...clothesOf(name), watch: false, watchNext: false, shy: false, x, y, seat }, now);
      room.people.set(id, person);
      // Up on the roof they have nowhere to go
      if (saved.phase === 'lobby') room.strollers.set(id, new Stroller(room.strollSeed(person, now), person, now, 500 + (n % 12) * 700));
    }
    if (!room.people.has(room.opener)) room.opener = room.host;
    room.countDoors();
    // Whatever their screens show already
    room.toldStale = room.isStale;
    room.toldRest = room.isLongSitting;
    if (saved.liftClock) room.tellLobby();
    return room;
  }
}

/** Somebody who has just come in: whatever is not said about them is as it is at the beginning. */
const somebody = (given: Pick<Person, 'id' | 'key' | 'who' | 'name' | 'look' | 'wear' | 'card' | 'watch' | 'watchNext' | 'shy'> & Partial<Person>, now: number): Person => ({
  bot: null, former: [], title: undefined, here: true, leftAt: 0, home: null, at: LOBBY, ride: null, cameFrom: LOBBY, x: 0, y: 0, walking: false, stillSince: now, fresh: true, goesUp: -Infinity, movedAt: now, allowance: 0, energy: 1,
  ...emptyHands(now), emotedAt: -Infinity, accuses: null, hadSay: false, eyes: null, wasCat: false, seat: null, past: '', changedAt: -Infinity, stats: noStats(), own: null, ...given,
});

/** Every id somebody is known by. */
const idsOf = ({ who, former }: Person): readonly string[] => (who === null ? [] : [who, ...former]);

/** How somebody looks to the others, without what they have left out. */
const seenOf = ({ look, wear, card }: { readonly [K in keyof Appearance]: Appearance[K] | undefined } & Pick<Appearance, 'look'>): Appearance =>
  ({ look, ...(wear ? { wear } : {}), ...(card ? { card } : {}) });

function appear(person: Person, { look, wear, card }: Appearance): void {
  Object.assign(person, { look, wear, card });
}

/** A tenth of a unit is less than a pixel. */
const tenth = (value: number): number => Math.round(value * 10) / 10;
