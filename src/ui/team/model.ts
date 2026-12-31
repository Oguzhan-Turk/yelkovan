import { LEAST, NEW_LIFT, canLeave, ridersFor, type LiftGame, type LiftNow } from '../../team/lift';
import type { Seated } from '../../team/doors';
import { CONFIG, type Perk, type Point } from '../../engine';
import type { PrankKind, Trace } from '../../team/cat';
import { BASEMENT, LOBBY, RIDING, type Place } from '../../team/building';
import {
  DOT, handsOf, toEmote, type AlarmInfo, type BlackoutInfo, type Dot, type Emote, type FloorBrief, type Goods, type House, type LobbyFun, type Mix, type NightRules, type OwnNumbers, type PersonInfo, type RoomEvent,
  type ServerMessage, type Visit,
} from '../../team/protocol';
import { paceWith, type Supply, type Thing, type Tool } from '../../team/things';
import type { Notice } from '../../team/words';
import { OFFICE } from '../../settings/office';

type Message<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;

/** The stage the game is at, with what the server said about it. */
export type Stage = Message<'lobby'> | Message<'draw'> | Message<'night'> | Message<'morning'> | Message<'end'> | Message<'roof'>;

/** Everybody else is shown this far in the past, so there is always a next position to walk to. */
export const DELAY_MS = 190;
const MEMORY_MS = 1500;
/** Further than this between two snapshots nobody walked. */
const JUMP = 16;

interface Sample extends Point {
  readonly at: number;
}

/** Somebody in the room with us. */
export class Figure {
  energy = 100;
  flags = 0;
  /** Where the server saw them last, and when it saw them take their last step, on its own clock: the same moment on every screen. */
  last: Point;
  steppedAt = -Infinity;
  emote: { readonly k: Emote; readonly at: number } | null = null;
  private samples: Sample[];

  constructor(
    readonly id: number,
    at: Point,
    now: number,
  ) {
    this.last = at;
    this.samples = [{ ...at, at: now }];
  }

  tell([, x, y, energy, flags]: Dot, now: number): void {
    this.energy = energy;
    if (x !== this.last.x || y !== this.last.y || flags & DOT.walking) this.steppedAt = now;
    this.flags = flags;
    this.stand({ x, y }, now);
  }

  /** Nothing new about them means they are still there. */
  stand(point: Point, now: number): void {
    const before = this.samples.at(-1)!;
    this.last = point;
    if (now <= before.at) return;
    if (Math.hypot(point.x - before.x, point.y - before.y) > JUMP) this.samples = [];
    this.samples.push({ x: point.x, y: point.y, at: now });
    while (this.samples.length > 2 && now - this.samples[1]!.at > MEMORY_MS) this.samples.shift();
  }

  /** Between the two positions around a moment. */
  positionAt(moment: number): Point {
    const { samples } = this;
    const next = samples.findIndex((s) => s.at >= moment);
    if (next === 0) return samples[0]!;
    if (next < 0) return samples.at(-1)!;
    const [a, b] = [samples[next - 1]!, samples[next]!];
    const t = (moment - a.at) / (b.at - a.at);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  /** What they carry, or sit on. */
  get hands(): Thing | null {
    return handsOf(this.flags);
  }
  is(flag: keyof typeof DOT): boolean {
    return (this.flags & DOT[flag]) !== 0;
  }
}

/** Where we are, and what applies there. */
export interface Here {
  readonly at: Place;
  /** While riding: where to, and when the door opens. */
  readonly to: Place | null;
  readonly opens: number;
  readonly rules: NightRules | null;
  readonly perks: readonly Perk[];
  /** Room we came from; the picture during a ride. */
  readonly from: Place;
}

/** What somebody has to be told about, beyond what is simply drawn. */
export type News =
  | { readonly n: 'stage'; readonly before: Stage['t'] | null }
  | { readonly n: 'place'; readonly at: Point }
  | { readonly n: 'event'; readonly event: RoomEvent; /** On the room's clock. */ readonly at: number }
  | { readonly n: 'note'; readonly note: Notice }
  /** What became of our own press. */
  | { readonly n: 'answer'; readonly answer: Message<'answer'> }
  /** We are the hidden cat and have finished another prank. */
  | { readonly n: 'prank'; readonly done: number }
  /** Co-workers have come, or one of them has finished their shift. */
  | { readonly n: 'crew'; readonly came: number; readonly left: readonly string[] }
  /** Somebody has picked their own name from the list. */
  | { readonly n: 'came'; readonly name: string }
  /** Something about the building's past is new, or the list we asked for is here. */
  | { readonly n: 'house'; readonly what: 'house' | 'list' }
  /** The phone has changed hands, or somebody has eaten: what it was before. */
  | { readonly n: 'fun'; readonly before: LobbyFun }
  /** The room does not know us any more: it was started anew. */
  | { readonly n: 'reset' }
  /** The lift has gone up to the studio, with us in it. */
  | { readonly n: 'up' };

const NOWHERE: Here = { at: LOBBY, to: null, opens: 0, rules: null, perks: [], from: LOBBY };

/** Everything known about the room, built up from its messages. Draws nothing and sends nothing. */
export class TeamModel {
  id = 0;
  host = 0;
  /** Who may end the running round; 0 while none runs. */
  ender = 0;
  building: string | null = null;
  /** What the building remembers, and the long lists once somebody has asked for them. */
  house: House | null = null;
  season: Message<'season'> | null = null;
  book: Message<'book'> | null = null;
  /** How often a name could not be picked: each is shown anew. */
  refusals = 0;
  /** What the lobby counts, while we are there. */
  fun: LobbyFun | null = null;
  /** We sit on the vacuum cleaner of the waiting room. */
  get isOnRobot(): boolean {
    return this.fun?.robot?.by === this.id;
  }
  /** Who carries the phone of the waiting room through this round. */
  pager: number | null = null;
  people: ReadonlyMap<number, PersonInfo> = new Map();
  /** How many have picked their name this evening, as far as we have heard; null before the first word of it. */
  private cameCount: number | null = null;
  stage: Stage | null = null;
  here: Here = NOWHERE;
  readonly figures = new Map<number, Figure>();
  readonly alarms = new Map<number, AlarmInfo>();
  brief: readonly FloorBrief[] = [];
  /** `brief` has come over this connection. */
  private briefed = false;
  blackout: BlackoutInfo | null = null;
  /** The room's clock runs this much slower than ours; 1 everywhere but on a server for trying things out. */
  slow = 1;
  votes: Message<'votes'> | null = null;
  /** The host's switch for the hidden cats. */
  catGame = true;
  /** What co-workers fill the building up to; 0: nobody has called any. */
  crew = 0;
  /** Somebody holds the support line, and nobody has picked up yet. */
  ringing = false;
  /** What the lift is set to, and what it does. */
  lift: LiftNow = NEW_LIFT;
  /** Lifts in the waiting room, when the lever over them was pulled last, and whether these floors have had two rounds. */
  doors = 1;
  mix: Mix | null = null;
  isStale = false;
  /** Tonight there may be a hidden cat on our floor. */
  mayHaveCat = false;
  /** We are the hidden cat, and these pranks are finished; null for everybody else. */
  pranks: readonly PrankKind[] | null = null;
  /** What lies and stands about on this floor: loose things, tools, what is missing; null where nobody keeps watch. */
  goods: Goods | null = null;
  /** Lamps of this floor's streak, and who has put them out last. */
  lamps = 0;
  lampsOutBy: number | null = null;
  /** The building falls asleep then, on the room's clock, because nobody has done anything for a long time; null: it is awake. */
  asleepAt: number | null = null;
  /** Who is on the way to whom on this floor, and with what, by whoever brings it. */
  readonly coming = new Map<number, { readonly to: number; readonly thing: Thing }>();
  /** Stations an owl has turned its head to: by which owl, and when they will ring, on the room's clock. */
  readonly foretold = new Map<string, { readonly by: number; readonly at: number }>();
  /** Guests may loot in the next round. */
  lootGame = true;
  /** When a colleague has put something into our hands last. */
  private handedAt = -Infinity;
  /** In the morning: the tools in the middle of the floor, and who was where last night. */
  tools: readonly Tool[] = [];
  visits: readonly Visit[] = [];
  /** What pranks have left behind where we are. */
  traces: readonly Trace[] = [];
  ballot: Message<'ballot'> | null = null;
  verdict: Message<'verdict'> | null = null;
  own: OwnNumbers | null = null;
  chainTitle = '';
  hour = 0;
  /** We have solved a part of the latest chain ourselves. */
  chainMine = false;
  /** Stations the chain runs through while it is open; solved parts stay in, to be ticked off. */
  chainAt: readonly string[] = [];

  get me(): PersonInfo | null {
    return this.people.get(this.id) ?? null;
  }
  get isCat(): boolean {
    return this.me?.watch === true;
  }
  get home(): number | null {
    return this.me?.home ?? null;
  }
  get isHost(): boolean {
    return this.host !== 0 && this.host === this.id;
  }
  get figure(): Figure | null {
    return this.figures.get(this.id) ?? null;
  }
  /** Holds a part of an open chain, or a switch. Once the chain is over there is nothing left to hold. */
  holds(figure: Figure | null): boolean {
    return figure?.is('holding') === true && (this.here.at === BASEMENT || this.openChain().length > 0);
  }
  get isHolding(): boolean {
    return this.holds(this.figure);
  }
  get floors(): number {
    const { stage } = this;
    if (stage?.t === 'draw' || stage?.t === 'night') return stage.floors;
    if (stage?.t === 'morning' || stage?.t === 'end') return stage.floors.length;
    return this.brief.length;
  }
  /** People of one floor, whoever they are visiting right now. */
  crewOf(floor: number | null): PersonInfo[] {
    return floor === null ? [] : [...this.people.values()].filter((p) => p.home === floor && !p.watch);
  }
  get players(): PersonInfo[] {
    return [...this.people.values()].filter((p) => !p.watch && !p.leaving);
  }

  /** Whose tag hangs where, co-workers included; `seat` null: nowhere yet. */
  get seated(): Seated[] {
    return this.players.map((p) => ({ id: p.id, seat: p.seat ?? null, bot: p.bot === true }));
  }
  /** The lever over the doors would do something for us now: there is more than one door, and nobody has called. */
  canMix(isAtDoors: boolean): boolean {
    return this.stage?.t === 'lobby' && this.doors > 1 && this.lift.game === 'night' && this.lift.leaves === undefined && this.mayCall(isAtDoors);
  }
  /** Enough of us for the chosen game. Somebody on a coffee break cannot start with us. */
  get canStart(): boolean {
    return this.canStartAs(this.lift.game);
  }
  canStartAs(game: LiftGame): boolean {
    return canLeave(game, this.riders) && (game !== 'roof' || this.lift.roof?.due === true);
  }
  /**
   * The others are up there already: whoever comes later goes after them, and needs nobody's word for it. Not while there
   * are enough down here and the button is theirs: then it takes everybody.
   */
  get canFollow(): boolean {
    return this.canFollowAs(this.lift.game);
  }
  canFollowAs(game: LiftGame): boolean {
    return game === 'words' && (this.lift.studio?.n ?? 0) > 0 && !(this.isHost && this.canStartAs(game));
  }
  /** Whoever would come along now, colleagues included. */
  get riders(): readonly { readonly bot: boolean; readonly watch: boolean }[] {
    return [...this.people.values()].filter((p) => p.here && !p.leaving).map((p) => ({ bot: p.bot === true, watch: p.watch }));
  }
  /** So many are here for the chosen game, and so many it takes. */
  get heads(): { readonly here: number; readonly least: number } {
    return { here: ridersFor(this.lift.game, this.riders).length, least: LEAST[this.lift.game] };
  }
  /** The button of the lift is ours: because we may start, or because whoever may has kept everybody waiting at the doors. */
  mayCall(isAtDoors: boolean): boolean {
    return this.isHost || (this.lift.leaves !== undefined && this.lift.by === this.id) || (this.lift.open === true && isAtDoors && (!this.isCat || this.lift.game !== 'night'));
  }

  hear(m: ServerMessage): News[] {
    switch (m.t) {
      case 'welcome': {
        const playing = this.stage !== null && this.stage.t !== 'lobby' && this.stage.t !== 'end' && this.stage.t !== 'roof';
        const news: News[] = this.id !== 0 && !m.back && playing ? [{ n: 'reset' }] : [];
        this.id = m.id;
        if (m.building !== undefined) this.building = m.building;
        if (m.house) this.house = m.house;
        // What we know about the floors is from before the break; the next beat brings all of it.
        this.briefed = false;
        this.slow = m.slow ?? 1;
        this.asleepAt = null;
        this.fun = null;
        this.cameCount = null;
        return news;
      }
      case 'people': {
        const before = this.people;
        this.host = m.host;
        this.ender = m.ender ?? 0;
        this.people = new Map(m.people.map((p) => [p.id, p]));
        const count = m.came?.count ?? 0;
        const came: News[] = this.cameCount !== null && count > this.cameCount && m.came ? [{ n: 'came', name: m.came.name }] : [];
        this.cameCount = count;
        return [...came, ...(this.stage?.t === 'lobby' && before.size > 0 ? this.crewNews(before) : [])];
      }
      case 'lobby':
        this.building = m.building;
        this.catGame = m.cats;
        this.lootGame = m.loot !== false;
        this.crew = m.crew ?? 0;
        this.ringing = m.ringing === true;
        this.lift = m.lift;
        this.doors = m.doors;
        this.mix = m.mix ?? null;
        this.isStale = m.stale === true;
        if (this.house && m.twist) this.house = { ...this.house, twist: m.twist };
        // It comes again when somebody puts up another name; that is no new beginning.
        if (this.stage?.t === 'lobby') return [];
        this.brief = [];
        this.blackout = null;
        this.own = null;
        this.fun = this.pager = null;
        return this.enter(m);
      case 'up':
        return [{ n: 'up' }];
      case 'roof':
        return this.enter(m);
      case 'fun': {
        const before = this.fun;
        this.fun = m;
        return before ? [{ n: 'fun', before }] : [];
      }
      case 'house':
        this.house = m.house;
        return [{ n: 'house', what: 'house' }];
      case 'season':
        this.season = m;
        return [{ n: 'house', what: 'list' }];
      case 'book':
        this.book = m;
        if (m.refused) this.refusals += 1;
        return [{ n: 'house', what: 'list' }];
      case 'draw':
        this.own = null;
        return this.enter(m);
      case 'night':
        this.votes = null;
        this.blackout = null;
        this.chainAt = [];
        this.mayHaveCat = m.cats;
        this.fun = null;
        this.pager = m.pager ?? null;
        this.pranks = m.pranks ?? null;
        this.hour = Math.max(0, Math.floor((m.now - m.starts) / m.hourMs));
        return this.enter(m);
      case 'morning':
        this.votes = this.ballot = this.verdict = null;
        this.blackout = null;
        this.tools = m.tools;
        this.visits = m.visits;
        this.forgetRoom();
        return this.enter(m);
      case 'clock': {
        const { stage } = this;
        if (stage?.t === 'morning') this.stage = { ...stage, voteEnds: m.voteEnds, next: m.next, ...(m.trial ? { trial: m.trial } : {}) };
        return [];
      }
      case 'end':
        this.building = m.building;
        this.blackout = null;
        // The numbers follow right behind; until then none are better than those of another game.
        this.own = null;
        this.forgetRoom();
        return this.enter(m);
      case 'place': {
        const { at, to, opens, perks } = m;
        // Our own legs move by the clock on the wall
        const rules = m.rules && this.slow !== 1 ? { ...m.rules, speed: m.rules.speed * this.slow } : m.rules;
        this.here = { at, to, opens, rules, perks, from: this.here.at === RIDING ? this.here.from : this.here.at };
        // The picture of the room we are leaving stays until the door opens somewhere else.
        if (at !== RIDING) this.forgetRoom();
        for (const alarm of m.alarms) this.open(alarm);
        if (at !== RIDING) {
          this.traces = m.traces;
          this.goods = m.goods;
        }
        this.chainMine = false;
        return [{ n: 'place', at: { x: m.x, y: m.y } }];
      }
      case 's':
        return this.beat(m);
      case 'votes':
        this.votes = m;
        return [];
      case 'ballot':
        this.ballot = m;
        return [];
      case 'verdict':
        this.verdict = m;
        return [];
      case 'pranks':
        this.pranks = m.done;
        return [{ n: 'prank', done: m.done.length }];
      case 'own':
        this.own = m.numbers;
        return [];
      case 'note':
        return [{ n: 'note', note: m.k }];
      case 'answer':
        return [{ n: 'answer', answer: m }];
      case 'bye':
        return [];
    }
  }

  /**
   * Whether an alarm needs others to stand elsewhere at the same time. What is left of a
   * failed chain is still marked as a part of it; only the strip tells that it is over.
   */
  inChain(alarm: AlarmInfo): boolean {
    const { at, from } = this.here;
    return alarm.chain && this.briefed && (this.brief[at === RIDING ? from : at]?.chain ?? 0) > 0;
  }
  openChain(): AlarmInfo[] {
    return [...this.alarms.values()].filter((a) => this.inChain(a));
  }
  /** What the alarm of a station cannot be fixed without; null when hands are enough. */
  needOf(station: string): Supply | null {
    return this.alarmAt(station)?.needs ?? null;
  }
  /** What we carry ourselves. */
  get hands(): Thing | null {
    return this.figure?.hands ?? null;
  }
  /** What is to be seen of a floor from outside: who stands where along it, and what rings, with 0..1 of its time gone. */
  floorSeen(floor: number): { readonly people: readonly { readonly id: number; readonly x: number; readonly working: boolean }[]; readonly ringing: readonly { readonly station: string; readonly urgency: number }[] } {
    const f = this.brief[floor];
    return {
      people: (f?.who ?? []).map(([id, x, working]) => ({ id, x, working: working === 1 })),
      ringing: (f?.rings ?? []).flatMap(([i, quarters]) => (OFFICE.room.stations[i] ? [{ station: OFFICE.room.stations[i].id, urgency: quarters / 4 }] : [])),
    };
  }
  /** The basement in the dark: who is down there, and the floor whose switch each of them holds. */
  get basementSeen(): readonly { readonly id: number; readonly x: number; readonly holds: number | null }[] {
    return (this.blackout?.down ?? []).map(([id, x, floor]) => ({ id, x, holds: floor < 0 ? null : floor }));
  }
  /**
   * How fast we are with what we carry, next to somebody with empty hands and as tired. The room lets nobody go
   * faster, so our own walker has to ask this too. The chair's swing comes on top (`chairPace` in team/things.ts).
   */
  pace(now: number): number {
    return paceWith(this.hands, now - this.handedAt);
  }
  /** On this floor we are somebody else's guest. */
  get isGuest(): boolean {
    return this.home !== null && this.here.at >= 0 && this.here.at !== this.home;
  }
  alarmAt(station: string): AlarmInfo | null {
    return [...this.alarms.values()].find((a) => a.station === station) ?? null;
  }

  private crewNews(before: ReadonlyMap<number, PersonInfo>): News[] {
    const now = [...this.people.values()].filter((p) => p.bot);
    const came = now.filter((p) => !p.leaving && !before.has(p.id)).length;
    const left = now.filter((p) => p.leaving && before.has(p.id) && !before.get(p.id)!.leaving).map((p) => p.name);
    return came > 0 || left.length > 0 ? [{ n: 'crew', came, left }] : [];
  }

  private enter(stage: Stage): News[] {
    const before = this.stage?.t ?? null;
    this.stage = stage;
    return [{ n: 'stage', before }];
  }

  private forgetRoom(): void {
    this.goods = null;
    this.lampsOutBy = null;
    this.foretold.clear();
    this.figures.clear();
    this.alarms.clear();
    this.coming.clear();
    this.chainAt = [];
    this.traces = [];
  }

  /** Until when the light in this room is low, on the room's clock. */
  get dimUntil(): number {
    return this.traces.find((t) => t.k === 'light')?.until ?? 0;
  }

  private open(alarm: AlarmInfo): void {
    // One incident per station: whatever was there is over.
    this.foretold.delete(alarm.station);
    for (const old of this.alarms.values()) if (old.station === alarm.station) this.alarms.delete(old.id);
    this.alarms.set(alarm.id, alarm);
  }

  private beat({ now, at, p, ev, b, x, g }: Message<'s'>): News[] {
    if (b) {
      this.brief = b;
      this.briefed = true;
    }
    if (x !== undefined) this.blackout = x;
    if (g && at === this.here.at) this.goods = g;
    if (at >= 0 && at === this.here.at && this.brief[at]) this.lamps = this.brief[at].lamps;
    const news: News[] = [];
    if (at === this.here.at && at !== RIDING) {
      if (p) {
        const there = new Set(p.map((d) => d[0]));
        for (const id of this.figures.keys()) if (!there.has(id)) this.figures.delete(id);
        for (const dot of p) {
          const known = this.figures.get(dot[0]);
          if (known) known.tell(dot, now);
          else {
            const figure = new Figure(dot[0], { x: dot[1], y: dot[2] }, now);
            figure.energy = dot[3];
            figure.flags = dot[4];
            this.figures.set(dot[0], figure);
          }
        }
      } else for (const figure of this.figures.values()) figure.stand(figure.last, now);
    }
    for (const event of ev ?? []) {
      // Events of a place we have just left are not for us, except what concerns the whole building.
      const everywhere = event.e === 'fell' || event.e === 'blackout';
      if (at !== this.here.at && !everywhere) continue;
      this.apply(event, now);
      news.push({ n: 'event', event, at: now });
    }
    if (at === this.here.at) {
      // Whoever comes to a floor in the middle of a chain, or after it, hears about it only this way.
      if (this.brief[at]?.chain === 0) this.breakChain();
      else if (this.chainAt.length === 0) this.chainAt = this.openChain().map((a) => a.station);
    }
    return news;
  }

  /** The chain is over: whatever is still ringing is an alarm like any other. */
  private breakChain(): void {
    this.chainAt = [];
    for (const alarm of this.alarms.values()) if (alarm.chain) this.alarms.set(alarm.id, { ...alarm, chain: false });
  }

  private apply(event: RoomEvent, now: number): void {
    switch (event.e) {
      case 'open':
        this.open(event.alarm);
        if (event.alarm.chain) this.chainAt = this.openChain().map((a) => a.station);
        break;
      case 'close':
        if (event.how === 'correct' && event.by === this.id && this.alarms.get(event.id)?.chain) this.chainMine = true;
        this.alarms.delete(event.id);
        break;
      case 'chain':
        this.chainTitle = event.title;
        if (event.is === 'open') this.chainMine = false;
        else this.breakChain();
        break;
      case 'hour':
        this.hour = event.hour;
        break;
      case 'trace':
        // Whoever has just arrived has been told already
        this.traces = [...this.traces.filter((t) => t.k !== event.trace.k), event.trace];
        break;
      case 'ease': {
        const alarm = this.alarms.get(event.id);
        if (!alarm) break;
        const { held: _, ...rest } = alarm;
        this.alarms.set(event.id, { ...rest, ends: event.ends, ...(event.held ? { held: true } : {}) });
        break;
      }
      case 'fit': {
        const alarm = this.alarms.get(event.id);
        if (!alarm) break;
        const { needs: _, ...rest } = alarm;
        this.alarms.set(event.id, rest);
        break;
      }
      case 'coming':
        if (event.to === null) this.coming.delete(event.by);
        else this.coming.set(event.by, { to: event.to, thing: event.thing });
        break;
      case 'drowsy':
        this.asleepAt = event.ends === 0 ? null : event.ends;
        break;
      case 'pass':
        if (event.to === this.id) this.handedAt = now;
        break;
      case 'lamps':
        this.lamps = event.n;
        this.lampsOutBy = event.by ?? null;
        break;
      case 'owl':
        this.foretold.set(event.station, { by: event.by, at: event.at });
        break;
      case 'emote': {
        const figure = this.figures.get(event.by);
        if (figure) figure.emote = { k: toEmote(event.k), at: now };
        break;
      }
      default:
        break;
    }
  }
}

/** Whether a floor still stands well above the line, for words and sounds. */
export const isClose = (meter: number): boolean => meter < CONFIG.meter.floor + (CONFIG.meter.max - CONFIG.meter.floor) * 0.22;
export const placeName = (at: Place): string => (at === BASEMENT ? 'Bodrum' : at === LOBBY ? 'Zemin kat' : at === RIDING ? 'Asansör' : `${at + 1}. kat`);
