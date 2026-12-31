import { GUIDE } from '../../content/team-guide';
import { CONFIG, distance, stationOf, type Point, type Station } from '../../engine';
import { OFFICE } from '../../settings/office';
import { OFFICE_ELEVATOR } from '../../team/building';
import { TEAM } from '../../team/config';
import type { Goods, Loss, RoomEvent } from '../../team/protocol';
import { TOOL_SPOTS, isLoot, isSupply, isTool, type Loot, type Supply, type Thing, type Tool } from '../../team/things';
import { clamp01, disc, fade, mix, type Ctx, type Rgb } from '../scene/paint';
import { drawPerson, owlProps, plumageOf, glance, type Prop, floorColor, type SpectatorOwl, type TeamPerson } from '../team-art';
import { HOLDER, IN_HAND, crateOf, glintOf, holderOf, lootNear, placeOf, shareOf, type ThingsLook } from '../team-art/floor-things';
import { softGlow } from '../team-art/light';
import { ease } from '../team-art/light-map';
import { SUPPLY_COLOR, drawHolder, drawHungClock, drawShape, drawStamp, drawThing, star } from '../team-art/things-art';
import { LOSS_S, drawLoss } from '../team-art/loss-art';
import { SIGNS, TRAIL_S, drawBalloon, drawBurst, drawShutRing, drawSoles, drawTick, drawTrail } from '../team-art/hints-art';
import { bubbleAt } from '../scene/art';
import { LOOP_S, drawToolLoop } from '../team-art/tool-loops';
import { formatCost, formatScore } from '../format';
import type { Cue } from './cues';
import { giverFor, isIdle, takerFor, type Someone } from './invites';
import { Heap, isSmall, type Cause } from './losses';
import type { Figure, TeamModel } from './model';
import { Waiting } from './waiting';
import { canPutDown, inTheWay, pickingUp, whereIsPart, whyNotOut, type Floor, type Hindrance, type Picking, type Reason } from './standing';

/**
 * Everything that happens with hands, things and guests on a floor (docs/game-design-faz-12.md §4, §8, §9):
 * what has just changed, and how far it is. Times are those of the scene, in seconds; it reads the model
 * and draws, and changes nothing of it.
 */

/** From one pair of hands to the other. */
export const FLIGHT_S = 0.42;
/** Into the holder of a station: shorter, it is only a push. */
const PUSH_S = 0.3;
/** Between having it in the hands and putting it in: long enough to see that one has it. */
const BREATH_S = 0.35;
/** The way of somebody who is shown the door. */
export const OUT = { stamp: 0.12, goes: 0.42, gone: 1.15, over: 2.1 } as const;
const SCALE = 2 / 3;
/** The lamps of the streak hang from the ceiling; the clock on the wall has the middle. */
const LAMPS: readonly Point[] = [{ x: 27.4, y: 2.9 }, { x: 41.4, y: 3.3 }, { x: 50, y: 1.15 }, { x: 58.6, y: 3.3 }, { x: 72.6, y: 2.9 }];
const WARM: Rgb = [255, 206, 120];

interface Flight {
  readonly thing: Thing;
  readonly from: Point;
  /** Whose hands it goes to, or where. */
  readonly to: number | Point;
  readonly at: number;
  readonly lasts: number;
  readonly own: boolean;
}
interface Stamp {
  readonly text: string;
  readonly tone: 'good' | 'bad';
  readonly spot: Point;
  readonly at: number;
}
interface Thrown {
  readonly person: TeamPerson;
  readonly at: number;
}
interface Tag {
  readonly text: string | null;
  readonly causes: readonly Cause[];
  readonly nail: Point;
  readonly at: number;
  readonly nth: number;
  readonly thing?: Loot | Tool;
  readonly floor?: number;
}
/** From somewhere in the room to where a part, or a tool, is now. */
interface Trail {
  readonly from: Point;
  readonly to: { readonly who: number } | { readonly spot: Point };
  readonly at: number;
  readonly color: string;
}
interface Balloon {
  readonly over: number | Point;
  /** `awake`: they need no coffee. `lit`: the lights are on. `home`: this belongs to the floor, and to nobody else. */
  readonly sign: 'awake' | 'home' | 'lit';
  readonly at: number;
}
/** Where we stand, for how many ms, whether our feet still move, and whom we are on the way to. */
export interface OwnStand {
  readonly at: Point;
  readonly still: number;
  readonly walking?: boolean;
  readonly meant?: number | null;
}
interface Flying {
  x: number;
  y: number;
  lift: number;
  wings: number;
  turn: number;
}

export class FloorShow {
  private time = 0;
  private flights: Flight[] = [];
  private stamps: Stamp[] = [];
  private thrown: Thrown[] = [];
  private readonly bumps = new Map<number, number>();
  /** Who has got something from a colleague, and when: they are quicker for a while. */
  private readonly swings = new Map<number, number>();
  /** What everybody holds, since when, and the same on the room's clock. */
  private readonly hands = new Map<number, { readonly thing: Thing | null; readonly at: number; readonly since: number }>();
  /** Until when two people who have handed each other something do not show each other out, on the room's clock. */
  private readonly friends = new Map<string, number>();
  /** The people as they were drawn last: whoever is thrown out is not in the room any more. */
  private people = new Map<number, TeamPerson>();
  private readonly owls = new Map<number, Flying>();
  /** What each station has been asking for, for the moment it gets it. */
  private readonly asked = new Map<string, Supply>();
  private filled: { readonly station: string; readonly thing: Supply; readonly at: number } | null = null;
  /** A sound that has to wait for its picture. */
  private later: { readonly at: number; readonly cue: Cue; readonly own: boolean } | null = null;
  private refusal: { readonly station: string; readonly at: number; readonly color: string } | null = null;
  private trails: Trail[] = [];
  private balloons: Balloon[] = [];
  /** Whoever has just got something from us, or we from them. */
  private ticks: { readonly who: number; readonly at: number }[] = [];
  /** What we stand and wait for, whatever it is, and what we have left too early. */
  readonly waiting = new Waiting();
  /** What standing here will bring, or why it brings nothing, and since when we know. */
  private picking: Picking | null = null;
  private hindrance: Hindrance | null = null;
  private hinderedAt = -Infinity;
  /** When our own feet came to rest, on the room's clock. */
  private stopped: number | null = null;
  /** Things on the floor, by when we have seen them there first. */
  private readonly laid = new Map<number, number>();
  /** Whom a finger has meant last, and why they do not go. */
  private pointed: { readonly id: number; readonly at: number } | null = null;
  private reason: Reason | null = null;
  private reasonAt = -Infinity;
  /** The stop, by its moment, that cannot show anybody out any more: only how we come to stand counts, not what is over since. */
  private spent = -Infinity;
  private meant: number | null = null;
  private lastMeant: number | null = null;
  /** What the lift has not taken along, until it is seen where it belongs. */
  private left: { readonly thing: Laid; readonly lands: number } | null = null;
  private readonly heap = new Heap();
  /** Things that have refused somebody, and when. */
  private readonly shakes = new Map<Thing, number>();
  private losses: Tag[] = [];
  /** Tools that have shown tonight what they do, and the one that does it now, over whoever has it. */
  private readonly shown = new Set<Tool>();
  private lesson: { readonly tool: Tool; readonly who: number; readonly at: number } | null = null;
  /** Whom what we carry would help, and whether the floor offers to take it. */
  private taker: number | null = null;
  /** Who has been handed something last. */
  private handedTo = 0;
  /** And who brings what we are waiting for. */
  private giver: number | null = null;
  private lacks: Supply | null = null;
  private idle = false;
  private lamps = 0;
  private lampsAt = -Infinity;
  private lampsBefore = 0;
  /** The first time each of the three verbs has worked for us. */
  private readonly knows = { take: false, bring: false, pass: false, put: false };
  /** We have had our one try tonight. */
  tried = false;
  look: ThingsLook = { goods: null, asked: new Set(), missing: null, hands: null, fresh: 1, pulled: 0, dark: false, tempted: false, now: 0 };
  /** Moments that want to be heard, for whoever owns the sound. */
  onCue: (cue: Cue, own: boolean, nth?: number) => void = () => {};

  constructor(
    private readonly model: TeamModel,
    private readonly calm: boolean,
  ) {}

  /** Another room: nothing that has begun in the last one goes on here. */
  clear(): void {
    this.flights = [];
    this.thrown = [];
    for (const map of [this.bumps, this.swings, this.hands, this.people, this.owls, this.asked, this.friends]) map.clear();
    this.filled = this.refusal = this.lesson = null;
    this.trails = [];
    this.balloons = [];
    this.ticks = [];
    this.laid.clear();
    this.picking = this.hindrance = this.pointed = this.reason = this.left = null;
    this.meant = this.lastMeant = null;
    this.shakes.clear();
    this.waiting.clear();
    this.losses = [];
    this.taker = this.giver = null;
    this.idle = false;
    this.lamps = this.lampsBefore = this.model.lamps;
    this.lampsAt = -Infinity;
  }

  /** The hidden cat has made something disappear: for us it is gone at once, for the others when they notice. */
  private hidden: { readonly thing: Loot; readonly until: number } | null = null;
  hid(thing: Loot, now: number): void {
    this.hidden = { thing, until: now + TEAM.guest.delayMs + 1_500 };
  }

  /** Everything is new again tonight. */
  newNight(): void {
    this.tried = false;
    this.heap.clear();
    this.shown.clear();
  }

  hear(event: RoomEvent, time: number, now: number): void {
    const { model } = this;
    this.time = time;
    const spot = (id: number): Point | null => this.people.get(id)?.at ?? model.figures.get(id)?.last ?? null;
    switch (event.e) {
      case 'pass': {
        const [from, to] = [spot(event.by), spot(event.to)];
        const own = event.by === model.id || event.to === model.id;
        if (from && to) this.flights.push({ thing: event.thing, from: chest(from), to: event.to, at: time, lasts: FLIGHT_S, own });
        if (isSupply(event.thing)) this.swings.set(event.to, time);
        this.handedTo = event.to;
        this.friends.set(pairOf(event.by, event.to), now + TEAM.guest.friendlyMs);
        if (own) {
          this.knows.pass = true;
          this.ticks.push({ who: event.by === model.id ? event.to : event.by, at: time + FLIGHT_S });
          if (this.pointed?.id === event.to || this.pointed?.id === event.by) this.pointed = null;
        }
        this.onCue('passed', own);
        break;
      }
      case 'close': {
        this.asked.delete(event.station);
        if (event.how === 'correct') break;
        this.lose(event.how === 'timeout' ? 'missed' : 'wrong', 'meter', event.cost, missNail(stationOf(OFFICE, event.station)), { own: event.by === model.id });
        break;
      }
      case 'fit': {
        const { thing } = event;
        this.asked.delete(event.station);
        const from = spot(event.by);
        const own = event.by === model.id;
        if (own) this.knows.bring = true;
        // Handed over a moment ago: it has to arrive in their hands before they can put it in
        const coming = this.flights.find((f) => f.to === event.by && f.thing === thing);
        const at = coming ? coming.at + coming.lasts + BREATH_S : time;
        this.filled = { station: event.station, thing, at };
        if (from) this.flights.push({ thing, from: chest(from), to: holderOf(stationOf(OFFICE, event.station)), at, lasts: PUSH_S, own });
        if (coming) this.later = { at, cue: 'fitted', own };
        else this.onCue('fitted', own);
        break;
      }
      case 'loss': {
        // Whoever belongs to another floor is told whose loss it is
        const floor = event.thing === undefined ? event.floor : undefined;
        const heard = this.lose(event.why, event.of, event.n, nailOf(event), { delay: event.why === 'rude' ? OUT.goes : 0, ...(event.thing ? { thing: event.thing } : {}), ...(floor === undefined ? {} : { floor }) });
        if (heard) this.onCue('lost', true);
        break;
      }
      case 'shut':
        this.shakes.set(event.thing, time);
        // What we have offered somebody who does not need it; or a tool that is not ours to take
        if (model.hands !== event.thing) { if (isTool(event.thing)) this.balloons.push({ over: above(placeOf(event.thing), 14), sign: 'home', at: time }); }
        else if (this.lastMeant !== null) this.balloons.push({ over: this.lastMeant, sign: event.why === 'full' ? 'awake' : 'home', at: time });
        this.onCue('refused', true);
        break;
      case 'lamps':
        this.lampsBefore = this.lamps;
        this.lampsAt = time;
        if (event.n > this.lamps) this.onCue('lampOn', true, event.n);
        else if (this.lamps > 0) this.onCue('lampsOut', event.by === model.id);
        this.lamps = event.n;
        break;
      case 'owl':
        this.onCue('foretold', event.by === model.id);
        break;
      case 'bump':
        this.bumps.set(event.by, time);
        this.onCue('bumped', event.by === model.id);
        break;
      case 'out': {
        const at = spot(event.who) ?? OFFICE_ELEVATOR;
        const own = event.who === model.id;
        this.throwOut(event.who, event.is, at);
        // Over the plate of the lift, which is in the middle of the picture by then; and a caught thief has nothing to be glad about
        if (own) this.stamps[this.stamps.length - 1] = { ...this.stamps.at(-1)!, tone: 'bad', spot: { x: 50, y: 30 } };
        if (event.thing) this.flights.push({ thing: event.thing, from: chest(at), to: placeOf(event.thing), at: time + OUT.stamp, lasts: 0.7, own: true });
        this.onCue('thrownOut', own || event.by === model.id);
        break;
      }
      case 'gone':
        if (!model.isGuest) this.stamp(GUIDE.guest.stamps.looted, 'bad', above(placeOf(event.thing), 8));
        this.onCue('lampsOut', false);
        break;
      default:
        break;
    }
  }

  private throwOut(who: number, is: 'caught' | 'rude', at: Point): void {
    const person = this.people.get(who);
    if (person) this.thrown.push({ person: { ...person, own: false }, at: this.time });
    this.stamp(GUIDE.guest.stamps[is], is === 'caught' ? 'good' : 'bad', above(at, 20));
  }

  /** The doors have shut behind us, and we have something that is not ours. */
  gotAway(time: number): void {
    this.time = time;
    const thing = this.hands.get(this.model.id)?.thing ?? null;
    if (thing !== null && (isLoot(thing) || isTool(thing))) this.stamp(GUIDE.guest.stamps.gotAway, 'good', { x: 50, y: 30 });
  }
  /** A right answer of ours on somebody else's floor. */
  neighbourly(station: string, time: number): void {
    this.time = time;
    const { front } = stationOf(OFFICE, station);
    this.stamp(GUIDE.guest.stamps.neighbour, 'good', above(front, 17));
  }
  private stamp(text: string, tone: Stamp['tone'], spot: Point): void {
    this.stamps.push({ text, tone, spot, at: this.time });
  }

  /** Hangs up what it was, with the number where it is worth one. False: only counted, and seen. */
  private lose(cause: Cause, of: Loss['of'], n: number, nail: Point, { own = false, delay = 0, thing, floor }: { readonly own?: boolean; readonly delay?: number; readonly thing?: Loot | Tool; readonly floor?: number } = {}): boolean {
    const { model } = this;
    const payer = floor ?? (model.isGuest ? model.here.at : undefined);
    const small = n > 0 && isSmall(cause, of, n, own);
    const text = small ? null : n === 0 ? 'olsun' : of === 'score' ? `−${formatScore(n)}` : formatCost(n);
    this.hang({ text, causes: [cause], nail, at: this.time + delay, ...(thing ? { thing } : {}), ...(payer === undefined ? {} : { floor: payer }) });
    if (!small) return true;
    const heap = this.heap.add(cause, n);
    if (heap) this.hang({ text: formatCost(heap.n), causes: heap.causes, nail: LIFT_NAIL, at: this.time + 0.7, ...(model.isGuest ? { floor: model.here.at } : {}) });
    return heap !== null;
  }
  private hang(tag: Omit<Tag, 'nth'>): void {
    this.losses.push({ ...tag, nth: this.losses.filter((l) => tag.at - l.at < LOSS_S && distance(l.nail, tag.nail) < 6).length });
  }

  /** Pressed with empty hands: the station throws open what it lacks, and dots run to where that is. */
  refuse(station: string, time: number): void {
    const needs = this.model.needOf(station);
    this.refusal = { station, at: time, color: needs ? SUPPLY_COLOR[needs] : '#ffd98a' };
    this.showWhere(station, time);
    this.onCue('refused', true);
  }
  /** Only the dots. */
  showWhere(station: string, time: number): void {
    const { model } = this;
    const needs = model.needOf(station);
    if (!needs) return;
    const holder = holderOf(stationOf(OFFICE, station));
    const own = model.hands === needs ? [{ id: model.id, at: this.people.get(model.id)?.at ?? holder, hands: needs }] : [];
    const is = whereIsPart(needs, stationOf(OFFICE, station).front, model.goods, [...own, ...this.others()]);
    this.trails = [{ from: { x: holder.x, y: holder.y - 4 }, to: 'who' in is ? is : { spot: 'loose' in is ? is.loose : crateOf(is.crate) }, at: time + 0.1, color: SUPPLY_COLOR[needs] }];
  }

  /** A finger has meant them: from now on it is seen why they do not go, or that they live here. */
  point(id: number, time: number): void {
    this.pointed = { id, at: time };
    this.reason = null;
  }

  /** The doors take us, and not what belongs to this floor: it goes back by itself. */
  leaveBehind(thing: Laid, time: number): void {
    this.time = time;
    const to = isTool(thing) ? placeOf(thing) : { x: 56, y: 36 };
    this.flights.push({ thing, from: { x: 50, y: 29 }, to, at: time + 0.2, lasts: 0.85, own: true });
    this.left = { thing, lands: time + 1.05 };
    this.lesson = null;
    this.onCue('passed', true);
  }
  /** The room we leave has still something to say: the ride waits for it, inside of its own time. */
  get holdsBack(): boolean {
    return this.left !== null || this.stamps.length > 0 || this.losses.some((l) => l.text !== null && this.time - l.at < 1);
  }
  isThrown(key: number): boolean {
    return this.thrown.some((t) => t.person.key === key);
  }
  /** Somebody as they were drawn last. */
  lastSeen(key: number): TeamPerson | null {
    return this.people.get(key) ?? null;
  }

  /** Somebody waits, or has just gone before it was done: the thing settles back, and shakes. */
  wait(share: number | null, own: OwnStand, time: number): void {
    this.time = time;
    const { model } = this;
    const loot = this.mayLoot && model.goods ? lootNear(own.at, model.goods, TEAM.guest.reach) : null;
    const thing = this.picking?.thing ?? loot;
    if (!this.waiting.follow(share === null ? null : { share, thing }, { spot: own.at, walking: own.walking === true, hands: model.hands }, time)) return;
    const { thing: left } = this.waiting.drain(time)!;
    if (left !== null) this.shakes.set(left, time);
    this.onCue('refused', false);
  }

  /** Free hands are what is missing here. */
  get wantsFreeHands(): boolean {
    return (this.hindrance?.k === 'full' || this.reason === 'full') && canPutDown(this.model.hands);
  }
  /** 0..1 of what it takes to pick up, or to use, what we stand at. */
  get pickingShare(): number | null {
    return this.picking?.share ?? null;
  }

  /** Seconds until the last part that was put in is seen in its place: until then nobody can want an answer. */
  get settlesIn(): number {
    return this.filled ? Math.max(0, this.filled.at + PUSH_S - this.time) : 0;
  }

  // --- Every frame -----------------------------------------------------------------------

  /** What has changed by itself since the last picture. `own`: where we stand, `still` for how many ms. */
  follow(time: number, now: number, own: OwnStand): void {
    this.time = time;
    const { model } = this;
    this.flights = this.flights.filter((f) => time - f.at < f.lasts);
    if (this.later && time >= this.later.at) {
      this.onCue(this.later.cue, this.later.own);
      this.later = null;
    }
    this.stamps = this.stamps.filter((s) => time - s.at < OUT.over);
    this.thrown = this.thrown.filter((t) => time - t.at < OUT.gone);
    this.losses = this.losses.filter((l) => time - l.at < LOSS_S);
    this.trails = this.trails.filter((t) => time - t.at < TRAIL_S);
    this.balloons = this.balloons.filter((b) => time - b.at < BALLOON_S);
    this.ticks = this.ticks.filter((t) => time - t.at < 1.3);
    if (this.filled && time - this.filled.at > 1) this.filled = null;
    this.teach(time);
    for (const figure of model.figures.values()) {
      const { id, hands } = figure;
      const before = this.hands.get(id);
      if (before?.thing === hands) continue;
      this.hands.set(id, { thing: hands, at: time, since: before === undefined ? -Infinity : now });
      if (id === model.id && hands === null && before?.thing != null && model.goods?.loose.some((l) => l.thing === before.thing && distance(l, figure.last) < 3)) this.knows.put = true;
      if (hands === null || before === undefined || this.flights.some((f) => f.to === id)) continue;
      if (id === model.id) {
        this.knows.take ||= isSupply(hands);
        if (isLoot(hands) || (isTool(hands) && model.isGuest)) this.tried = true;
      }
      this.onCue('taken', id === model.id);
    }
    const asked = new Set<Supply>();
    for (const { station, needs } of model.alarms.values()) {
      if (!needs) continue;
      asked.add(needs);
      this.asked.set(station, needs);
    }
    if (model.lamps !== this.lamps) [this.lamps, this.lampsBefore] = [model.lamps, model.lamps];
    const { hands } = model;
    if (this.hidden && now > this.hidden.until) this.hidden = null;
    const known = model.goods && this.hidden && !model.goods.gone.includes(this.hidden.thing) ? { ...model.goods, gone: [...model.goods.gone, this.hidden.thing] } : model.goods;
    const goods = this.left && known && time >= this.left.lands ? putBack(known, this.left.thing) : known;
    const front = OFFICE.room.stations.find((s) => model.needOf(s.id) !== null && distance(s.front, own.at) <= CONFIG.walk.reach);
    const lacking = front ? model.needOf(front.id) : null;
    const others = this.others();
    this.giver = model.isCat ? null : giverFor({ at: own.at, hands }, others, lacking);
    this.lacks = lacking;
    this.look = {
      goods, asked, hands, now, dark: model.blackout !== null, missing: hands === lacking || this.giver !== null ? null : lacking,
      fresh: this.knows.take && this.knows.bring ? 0.25 : 1, pulled: model.blackout ? this.pullingFuse(now) : 0,
      tempted: this.mayLoot, shake: (thing) => this.shakeOf(thing), risen: (thing) => (this.calm ? 0 : this.waiting.risen(thing, this.time)), mugs: model.pranks !== null && !model.pranks.includes('cup'),
    };
    this.taker = model.isCat ? null : takerFor({ at: own.at, hands }, others, OFFICE.room.stations.flatMap((s) => (model.needOf(s.id) === null ? [] : [{ front: s.front, thing: model.needOf(s.id)! }])), CONFIG.walk.reach);
    const since = this.hands.get(model.id)?.since ?? now;
    this.idle = !this.knows.put && !model.isCat && own.still > 0 && isIdle(hands, now - since, asked, this.taker);
    this.meant = own.meant ?? null;
    if (this.meant !== null) this.lastMeant = this.meant;
    this.stand(own, now, lacking !== null || (front === undefined && OFFICE.room.stations.some((s) => model.alarmAt(s.id) !== null && distance(s.front, own.at) <= CONFIG.walk.reach)));
  }

  /** What standing here comes to; and, if it is nothing, why. */
  private stand(own: OwnStand, now: number, busy: boolean): void {
    const { model, time } = this;
    const { goods, asked, dark } = this.look;
    for (const { id } of goods?.loose ?? []) if (!this.laid.has(id)) this.laid.set(id, now);
    const figure = model.figure;
    const plays = goods !== null && figure !== null && !model.isCat && model.here.at >= 0 && model.stage?.t === 'night';
    const before = this.hindrance;
    if (!plays) {
      this.picking = this.hindrance = this.reason = null;
      return;
    }
    const { rules } = model.here;
    const since = Math.max(figure.steppedAt, this.hands.get(model.id)?.since ?? -Infinity);
    const still = own.still > 0 ? Math.max(0, Math.min(own.still, now - since)) : 0;
    const me = { at: own.at, still, hands: model.hands, riding: figure.is('riding'), energy: figure.energy / 100, athome: !model.isGuest };
    const floor: Floor = {
      goods, asked, now, dark, busy, brews: rules !== null && model.hour >= rules.restBrokenUntil && goods.dry <= now,
      cameFor: (id) => figure.steppedAt > (this.laid.get(id) ?? -Infinity),
    };
    if (own.walking === true) this.stopped = null;
    else this.stopped ??= now;
    // The room hears of our stop a little later; until it has given us the thing the ring is not quite full
    const here = now - Math.max(this.stopped ?? now, this.hands.get(model.id)?.since ?? -Infinity);
    const picking = own.walking === true ? null : pickingUp({ ...me, still: Math.max(still, here) }, floor);
    this.picking = picking && { ...picking, share: Math.min(0.96, picking.share) };
    this.hindrance = own.walking === true ? null : inTheWay(me, floor);
    if (this.hindrance && (before?.k !== this.hindrance.k || JSON.stringify(before) !== JSON.stringify(this.hindrance))) this.hinder(this.hindrance);
    // Whoever keeps standing there wants to know it once more
    else if (this.hindrance?.k === 'taken' && time - this.hinderedAt > AGAIN_S) this.hinder(this.hindrance, false);
    if (still > 0 && still < 500 && (model.hands !== null || this.ringsAt(figure))) this.spent = figure.steppedAt;
    this.reason = this.reasonNow(own, now);
    if (this.pointed && time - this.pointed.at > POINTED_S) this.pointed = null;
  }
  private hinder(is: Hindrance, heard = true): void {
    const { time } = this;
    this.hinderedAt = time;
    if (is.k === 'short') return;
    if (is.k === 'taken') {
      const to = is.to ? { spot: is.to } : is.by === null ? null : { who: is.by };
      if (to) this.trails = [{ from: above(placeOf(is.tool), 2), to, at: time, color: '#ffd98a' }];
    } else if (is.k === 'idle') {
      this.shakes.set(is.tool, time);
      this.balloons.push({ over: above(placeOf(is.tool), 13), sign: 'lit', at: time });
    }
    if (heard) this.onCue('refused', true);
  }

  /** Why the one we have pointed at does not go, once we are next to them. */
  private reasonNow(own: OwnStand, now: number): Reason | null {
    const { model, pointed } = this;
    const guest = pointed && model.figures.get(pointed.id);
    const me = model.figure;
    if (!guest || !me || model.isGuest || own.walking === true || own.still <= 0) return null;
    const info = model.people.get(guest.id);
    if (!info || info.watch || distance(guest.last, own.at) > TEAM.guest.grabReach + 1.5) return null;
    const isGuest = info.home !== model.here.at && this.isBound(info.home);
    // Handing something over is no showing out: that has its own signs
    if (!isGuest && (model.hands !== null || guest.hands !== null)) return null;
    const why = whyNotOut({
      guest: isGuest, hands: model.hands, rings: this.ringsAt(me),
      friends: (this.friends.get(pairOf(me.id, guest.id)) ?? -Infinity) > now, cameFirst: guest.steppedAt <= me.steppedAt + 200 && this.spent !== me.steppedAt,
    });
    if (why !== null && why !== this.reason) {
      this.reasonAt = this.time;
      this.onCue('refused', true);
    }
    return why;
  }
  private ringsAt(f: Figure): boolean {
    return OFFICE.room.stations.some((s) => this.model.alarmAt(s.id) !== null && distance(s.front, f.last) <= CONFIG.walk.reach + 1);
  }

  /** Everybody else who plays here, for the invitations. */
  others(): readonly Someone[] {
    const { model } = this;
    return [...model.figures.values()].flatMap((f) => (f.id === model.id || model.people.get(f.id)?.watch !== false ? [] : [{ id: f.id, at: this.people.get(f.id)?.at ?? f.last, hands: f.is('riding') ? 'chair' as const : f.hands, walking: f.is('walking'), energy: f.energy }]));
  }

  /** Whoever is the first tonight to have a tool in use shows everybody what it does. */
  private teach(time: number): void {
    const { model } = this;
    if (this.lesson && time - this.lesson.at > LOOP_S + 0.5) this.lesson = null;
    if (this.lesson) return;
    for (const f of model.figures.values()) {
      const tool = f.is('riding') ? 'chair' : f.is('speaking') ? 'megaphone' : isTool(f.hands) && !model.isGuest ? f.hands : null;
      if (tool === null || this.shown.has(tool)) continue;
      this.shown.add(tool);
      this.lesson = { tool, who: f.id, at: time };
      return;
    }
  }

  private shakeOf(thing: Thing): number {
    const age = this.time - (this.shakes.get(thing) ?? -Infinity);
    return age > 0.6 || this.calm ? 0 : Math.sin(age * 42) * (0.6 - age) * 3;
  }

  /** On somebody else's floor, with empty hands, and with a rule that lets us. */
  private get mayLoot(): boolean {
    const { model } = this;
    return model.isGuest && model.lootGame && !this.tried && model.hands === null && model.brief[model.here.at]?.danger === false && this.isBound(model.home);
  }
  /** Their own floor still stands: elsewhere they are guests. */
  private isBound(home: number | null): boolean {
    return home !== null && this.model.brief[home]?.alive === true;
  }

  private pullingFuse(now: number): number {
    const { model } = this;
    let most = 0;
    for (const f of model.figures.values()) {
      if (model.people.get(f.id)?.home !== model.here.at || f.is('walking') || distance(f.last, TOOL_SPOTS.fuse) > TEAM.things.reach) continue;
      most = Math.max(most, shareOf(now - f.steppedAt, TEAM.tools.fuse.holdMs));
    }
    return most;
  }

  /** The spare fuse in its box, while everything is dark: the way out that is not the lift. */
  get spare(): boolean {
    return this.look.dark && this.model.goods?.tools.some((t) => t.tool === 'fuse' && t.at === 'home' && !t.used) === true;
  }

  /** 0..1 of the time it takes to pocket what we stand at; null where there is nothing for us. */
  looting(own: { readonly at: Point; readonly still: number }): number | null {
    const { goods } = this.model;
    if (!goods || !this.mayLoot || own.still <= 0 || lootNear(own.at, goods, TEAM.guest.reach) === null) return null;
    return shareOf(own.still, TEAM.guest.lootMs);
  }

  /** Whoever shows somebody the door, with us as one of the two: at whose feet, and how far it is. */
  private gripping(now: number): { readonly guest: number; readonly share: number } | null {
    const { model } = this;
    const { grabReach, grabMs } = TEAM.guest;
    const own = model.figure;
    if (!own || model.isCat || model.here.at < 0) return null;
    const stands = (f: Figure): number => (f.is('walking') ? 0 : now - f.steppedAt);
    const rings = (f: Figure): boolean => this.ringsAt(f);
    for (const guest of model.figures.values()) {
      const info = model.people.get(guest.id);
      if (!info || info.watch || info.home === model.here.at || !this.isBound(info.home)) continue;
      for (const host of model.figures.values()) {
        if ((host.id !== model.id && guest.id !== model.id) || model.people.get(host.id)?.home !== model.here.at) continue;
        const still = stands(host);
        // With something in the hands it is no showing out, nor after that has just been handed over
        if (host.hands !== null || (this.hands.get(host.id)?.since ?? -Infinity) > host.steppedAt + 100 || (this.friends.get(pairOf(host.id, guest.id)) ?? -Infinity) > host.steppedAt + 400) continue;
        // Who has come to stand next to them, and not they next to somebody who was there already
        if (host.id === model.id && this.spent === host.steppedAt) continue;
        if (still <= 0 || distance(host.last, guest.last) > grabReach || rings(host) || guest.steppedAt > host.steppedAt + 200) continue;
        return { guest: guest.id, share: shareOf(still, grabMs) };
      }
    }
    return null;
  }

  // --- People ----------------------------------------------------------------------------

  /** What somebody has in their hands in the picture: not before it has arrived there. */
  private inHands(figure: Figure): Thing | null {
    // The room is quicker than the picture: it is in there already, and here still on its way from hand to hand
    const { filled } = this;
    const put = this.flights.find((f) => typeof f.to !== 'number' && filled !== null && f.thing === filled.thing && f.at === filled.at && f.at > this.time);
    if (put && filled && this.handedTo === figure.id && !this.flights.some((f) => f.to === figure.id)) return filled.thing;
    return this.flights.some((f) => f.to === figure.id && this.time - f.at < f.lasts) ? null : figure.hands;
  }

  /** What hands, chairs and walls make of somebody. */
  poseOf(figure: Figure, at: Point): Partial<TeamPerson> {
    const { time, calm } = this;
    const carry = this.inHands(figure);
    const bump = time - (this.bumps.get(figure.id) ?? -Infinity);
    const swing = time - (this.swings.get(figure.id) ?? -Infinity);
    const popped = clamp01((time - (this.hands.get(figure.id)?.at ?? -Infinity)) / 0.22);
    const beat = Math.sin(popped * Math.PI);
    return {
      ...(carry === null ? {} : { carry: { thing: carry, size: calm ? 1 : 0.7 + 0.3 * popped + 0.28 * beat, off: this.leaning(figure, at) } }),
      ...(figure.is('riding') ? { chair: true } : {}),
      ...(bump < 0.9 ? { dismay: 1 - bump / 0.9, ...(calm ? {} : { hop: Math.max(0, Math.sin((bump / 0.32) * Math.PI)) * (bump < 0.32 ? 3 : 0) }) } : {}),
      ...(swing < TEAM.things.relay.ms / 1000 && !calm ? { swing: 1 - swing / (TEAM.things.relay.ms / 1000) } : {}),
      ...this.reaching(figure, at),
    };
  }

  /** 0..1 and back, for a hand that asks and a thing that would like to go: the same beat for both. */
  private get asking(): number {
    return this.calm ? 0.8 : 0.55 + 0.45 * Math.sin(this.time * 4.2);
  }
  /** Whoever needs what we have turns to us and holds out a hand; less so once we know. */
  private reaching(figure: Figure, at: Point): Partial<TeamPerson> {
    // Theirs for what we carry, or our own for what is on its way to us
    const waits = figure.id === this.model.id;
    const other = waits ? (this.giver === null ? undefined : this.people.get(this.giver)?.at) : this.people.get(this.model.id)?.at;
    // The room has told them that somebody brings them something: they wait, and look at whoever it is
    const bringer = figure.is('walking') ? undefined : [...this.model.coming].find(([, { to }]) => to === figure.id)?.[0];
    const from = bringer === undefined ? undefined : this.people.get(bringer)?.at;
    if (from && figure.hands === null && this.giver === null) {
      const side = from.x >= at.x ? 1 : -1;
      return { facing: { x: side * 0.8, y: from.y < at.y - 6 ? -0.4 : 0.6 }, reach: { side, out: 0.6 + 0.3 * this.asking } };
    }
    // Whoever we have picked sees us coming, whatever we bring them
    const chosen = figure.id === this.meant && canPass(this.model) && (figure.hands === null || this.model.hands === 'coffee');
    const gave = waits ? this.ticks.find((t) => this.time - t.at < 0.35) : undefined;
    if (gave) return { reach: { side: (this.people.get(gave.who)?.at.x ?? 99) >= at.x ? 1 : -1, out: 0.9 } };
    if ((waits ? this.giver === null : figure.id !== this.taker && !chosen) || !other || figure.is('walking')) return {};
    const side = other.x >= at.x ? 1 : -1;
    return { facing: { x: side * 0.8, y: 0.6 }, reach: { side, out: chosen ? 0.75 + 0.25 * this.asking : this.knows.pass ? 0.55 : 0.6 + 0.4 * this.asking } };
  }
  /** What we carry leans towards them; what has just refused shakes. */
  private leaning(figure: Figure, at: Point): Point {
    const { model } = this;
    const taker = this.meant ?? this.taker;
    const near = figure.id === model.id || distance(at, this.people.get(model.id)?.at ?? at) < 9;
    const x = figure.hands !== null && near ? this.shakeOf(figure.hands) : 0;
    // Full hands: it is lifted, and shaken, over and over. The same for whoever cannot take what we bring
    const mine = figure.id === model.id && (this.hindrance?.k === 'full' || this.reason === 'full');
    const theirs = figure.id === this.meant && figure.hands !== null && canPass(model) && model.hands !== 'coffee';
    if (figure.hands !== null && (mine || theirs)) {
      const age = (this.time - (mine ? Math.max(this.reason === 'full' ? this.reasonAt : -Infinity, this.hindrance?.k === 'full' ? this.hinderedAt : -Infinity) : 0)) % 1.5;
      const up = this.calm ? 1 : Math.sin(clamp01(age / 0.95) * Math.PI);
      return { x: this.calm ? 0 : Math.sin(age * 30) * up * 1.3, y: -4.6 * up };
    }
    const to = figure.id === model.id && taker !== null ? this.people.get(taker)?.at : figure.id === this.giver ? this.people.get(model.id)?.at : undefined;
    if (!to) return { x, y: 0 };
    const far = Math.max(1, distance(at, to));
    const lean = (this.knows.pass ? 1 : 2.6) * this.asking;
    return { x: x + ((to.x - at.x) / far) * lean, y: ((to.y - at.y) / far) * lean * 0.7 };
  }

  remember(people: readonly TeamPerson[]): void {
    this.people = new Map(people.flatMap((p) => (p.key === undefined ? [] : [[p.key, p] as const])));
  }

  /** On their way out: they stand up straight, are pushed, and the doors take them. */
  ghosts(time: number): readonly Prop[] {
    return this.thrown.map(({ person, at }) => {
      const age = time - at;
      const gone = ease(age, OUT.goes, OUT.gone);
      const back = this.calm ? 0 : Math.sin(clamp01(age / OUT.goes) * Math.PI) * 1.6;
      const spot = { x: mix(person.at.x, 50, gone), y: mix(person.at.y + back, 30.5, gone) };
      const { carry: _, chair: __, ...plain } = person;
      return {
        y: spot.y, alive: true,
        draw: (ctx: Ctx): void => {
          ctx.save();
          ctx.translate(spot.x, spot.y);
          ctx.scale(SCALE, SCALE);
          fade(ctx, 1 - ease(age, OUT.gone - 0.2, OUT.gone));
          if (!this.calm) ctx.rotate(Math.sin(gone * Math.PI) * 0.22 * (person.at.x > 50 ? 1 : -1));
          drawPerson(ctx, { ...plain, at: { x: 0, y: 0 }, facing: { x: 0, y: 1 }, dismay: 1, cheer: 'both', hop: this.calm ? 0 : Math.abs(Math.sin(gone * Math.PI * 3)) * 2.4, gait: 0, stride: 0 }, time, this.calm);
          ctx.restore();
        },
      };
    });
  }
  /** Somebody is on their way through the doors. */
  get leaving(): boolean {
    return this.thrown.some((t) => this.time - t.at > OUT.goes - 0.1);
  }

  // --- Owls --------------------------------------------------------------------------------

  /** An owl on this floor: on the wing, on the floor, or on top of the station it watches. */
  owlOf(figure: Figure, name: string, own: boolean, at: Point, hoot: number, dt: number): SpectatorOwl {
    const { calm, time, model } = this;
    const perched = figure.is('perched') ? nearestStation(figure.last) : null;
    const walking = figure.is('walking') || distance(figure.last, at) > 1.5;
    const seat = perched ? perchOf(perched) : at;
    const goal: Flying = { x: seat.x, y: seat.y, lift: walking && !calm ? 9 : 0, wings: walking ? 1 : 0, turn: 0 };
    const state = this.owls.get(figure.id) ?? { ...goal };
    this.owls.set(figure.id, state);
    const quick = calm ? 1 : 1 - Math.exp(-dt * 9);
    for (const key of ['x', 'y', 'lift', 'wings'] as const) state[key] = mix(state[key], goal[key], quick);
    // What it has seen coming: the head is there before the bell is
    const warned = [...model.foretold].find(([, f]) => f.by === figure.id);
    const look = glance(figure.id * 7 + 3, time, calm);
    const target = warned ? Math.max(-1, Math.min(1, (stationOf(OFFICE, warned[0]).front.x - state.x) / 6 || (state.x > 50 ? 1 : -1))) : look.turn;
    state.turn = mix(state.turn, target, calm ? 1 : 1 - Math.exp(-dt * (warned ? 26 : 10)));
    const flap = state.wings > 0.05 && !calm ? 0.55 + 0.45 * Math.sin(time * 17) : state.wings;
    return {
      id: name, key: figure.id, name, plumage: plumageOf(figure.id), at: { x: state.x, y: state.y }, lift: state.lift, own,
      pose: { turn: state.turn, awake: warned ? 1.18 : look.awake, wings: state.wings * flap }, ...(hoot < 3 ? { hoot } : {}),
    };
  }
  owlProps(owls: readonly SpectatorOwl[]): readonly Prop[] {
    // Whoever sits on a station is above everybody who stands in front of it
    return owlProps(owls, SCALE);
  }

  // --- The picture --------------------------------------------------------------------------

  /** The holes in the stations that lack something, under the people. */
  drawHolders(ctx: Ctx): void {
    const { model, time, calm, look } = this;
    for (const s of OFFICE.room.stations) {
      const alarm = model.alarmAt(s.id);
      const filled = this.filled?.station === s.id && time - this.filled.at < 0.9 ? this.filled : null;
      const thing = alarm?.needs ?? filled?.thing;
      if (!thing) continue;
      drawHolder(ctx, holderOf(s), HOLDER, {
        thing, filled: filled !== null && time - filled.at >= PUSH_S, held: alarm?.held === true, wants: look.hands === thing ? 1 : 0.45,
        refused: this.refusal?.station === s.id ? time - this.refusal.at : 9, calm,
      }, time);
    }
  }

  /** Under the people: who is being shown the door. */
  drawGrip(ctx: Ctx, now: number): void {
    const grip = this.gripping(now);
    const at = grip && this.people.get(grip.guest)?.at;
    if (!grip || !at) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (const [width, color, share] of [[2, 'rgba(12, 17, 28, 0.7)', 1], [1.1, '#ff8a5c', grip.share]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.ellipse(at.x, at.y, 5.4, 2.2, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** What shines by itself, over the light of the room. */
  drawOver(ctx: Ctx, now: number, called: Station | null): void {
    const { time, model, calm } = this;
    this.drawLamps(ctx);
    const { goods } = model;
    if (goods && goods.hung > now) drawHungClock(ctx, { x: 50, y: 5.8 }, (goods.hung - now) / TEAM.tools.clock.runsMs, time, calm);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const [id, { at }] of model.foretold) {
      // It has not rung yet; something behind the glass has begun to stir
      const { x, y, w, h } = stationOf(OFFICE, id).box;
      const near = clamp01(1 - (at - now) / TEAM.owl.earlyMs);
      softGlow(ctx, x + w / 2, y + h / 2, 13, [190, 150, 255], (0.4 + 0.5 * near) * (calm ? 1 : 0.75 + 0.25 * Math.sin(time * 13)));
    }
    // And two eyes that have never been so wide
    for (const { by } of model.foretold.values()) {
      const owl = this.owls.get(by);
      if (owl) softGlow(ctx, owl.x + owl.turn, owl.y - owl.lift - 4, 6.5, [255, 206, 110], 0.6);
    }
    const { missing } = this.look;
    if (missing) softGlow(ctx, crateOf(missing).x, crateOf(missing).y - 3, 13, WARM, 0.4 * glintOf(missing, this.look));
    ctx.restore();
    if (called) this.drawVoice(ctx, called);
    this.drawWish(ctx);
    this.drawHints(ctx);
    for (const f of this.flights) this.drawFlight(ctx, f);
    this.drawLesson(ctx);
    for (const [id, at] of this.bumps) {
      const person = this.people.get(id);
      const age = time - at;
      if (!person || age > 1) continue;
      for (let i = 0; i < 4; i++) {
        const a = age * 5 + (i * Math.PI) / 2;
        star(ctx, person.at.x + Math.cos(a) * 4, person.at.y - 13 + Math.sin(a) * 1.3, 1.1 * (1 - age), '#ffd98a');
      }
    }
  }

  /** On which side of us there is a place for what we hold, if nobody has any use for it; 0: none is shown. */
  placeSide(own: Point): -1 | 0 | 1 {
    return (!this.idle && !this.wantsFreeHands) || this.model.hands === null ? 0 : own.x > 70 ? -1 : 1;
  }
  /** Under the people: that place. */
  drawPlaceFor(ctx: Ctx, own: Point): void {
    const { hands } = this.model;
    const side = this.placeSide(own);
    if (side === 0 || hands === null) return;
    const at = { x: own.x + 6 * side, y: own.y + 1.6 };
    const beat = this.asking;
    disc(ctx, at.x, at.y, 5, 1.9, `rgba(255, 226, 160, ${0.2 + 0.3 * beat})`);
    drawShape(ctx, hands, at, IN_HAND * 1.1, '#fff1d6', 0.5 + 0.45 * beat);
    // Down there
    const y = at.y - 10.5 + (this.calm ? 0 : beat * 2);
    ctx.fillStyle = `rgba(255, 226, 160, ${0.7 + 0.3 * beat})`;
    ctx.beginPath();
    for (const [dx, dy] of [[-0.8, -2.4], [0.8, -2.4], [0.8, 0], [2.4, 0], [0, 2.8], [-2.4, 0], [-0.8, 0]] as const) ctx.lineTo(at.x + dx, y + dy);
    ctx.fill();
  }

  /** Why nothing has happened, or that something has. */
  private drawHints(ctx: Ctx): void {
    const { time, calm, refusal, model } = this;
    if (refusal) {
      const at = holderOf(stationOf(OFFICE, refusal.station));
      drawBurst(ctx, { x: at.x, y: at.y - 5.5 * HOLDER }, { w: 5.8 * HOLDER, h: 4.7 * HOLDER }, time - refusal.at, refusal.color, calm);
    }
    for (const { from, to, at, color } of this.trails) {
      const goal = 'spot' in to ? { x: to.spot.x, y: to.spot.y - 3.5 } : this.people.get(to.who)?.at;
      if (goal) drawTrail(ctx, from, 'spot' in to ? goal : chest(goal), time - at, color, calm);
    }
    for (const { who, at } of this.ticks) {
      const person = this.people.get(who)?.at;
      if (person) drawTick(ctx, { x: person.x, y: person.y - 17.5 }, time - at, calm);
    }
    const plate = SIGNS.home(floorColor(model.here.at), String(model.here.at + 1));
    for (const { over, sign, at } of this.balloons) {
      const person = typeof over === 'number' ? this.people.get(over)?.at : undefined;
      const spot = typeof over === 'number' ? person && { x: person.x, y: person.y - 18.5 } : over;
      if (spot) drawBalloon(ctx, spot, time - at, BALLOON_S, calm, sign === 'home' ? plate : SIGNS[sign]);
    }
    const guest = this.pointed && this.people.get(this.pointed.id)?.at;
    if (!guest || this.reason === null || this.reason === 'full' || this.reason === 'step') return;
    drawBalloon(ctx, { x: guest.x, y: guest.y - 18.5 }, time - this.reasonAt, BALLOON_S, calm, this.reason === 'ours' ? plate : SIGNS[this.reason]);
  }

  /** Under the people: a ring that does not close, and where to stand instead. */
  drawUnder(ctx: Ctx): void {
    const beat = this.asking;
    const guest = this.pointed && this.people.get(this.pointed.id)?.at;
    if (guest && this.reason !== null && this.reason !== 'ours') drawShutRing(ctx, guest, beat);
    const own = this.people.get(this.model.id)?.at;
    if (own && guest && this.reason === 'step') drawSoles(ctx, { x: own.x + (own.x > guest.x ? 5 : -5), y: own.y + 1 }, beat);
    if (this.hindrance?.k === 'short') drawSoles(ctx, this.hindrance.front, beat);
    // Whom we are bringing something: the floor around them is theirs until they have it
    const meant = this.meant === null || !canPass(this.model) ? undefined : this.people.get(this.meant)?.at;
    if (meant) {
      ctx.strokeStyle = `rgba(255, 226, 160, ${0.45 + 0.45 * beat})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.ellipse(meant.x, meant.y, 5 + beat, 2.1 + beat * 0.4, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /** The first times: the thing shows the way it would like to go, over and over. */
  private drawWish(ctx: Ctx): void {
    const { taker, giver, time, calm, model } = this;
    const self = this.people.get(model.id)?.at;
    const other = this.people.get(giver ?? taker ?? -1)?.at;
    const thing = giver === null ? model.hands : this.lacks;
    if (this.knows.pass || !self || !other || thing === null || this.flights.length > 0) return;
    const [own, to] = giver === null ? [self, other] : [other, self];
    const t = calm ? 0.55 : ease((time * 0.62) % 1, 0.08, 0.86);
    const [from, goal] = [chest(own), chest(to)];
    const arc = Math.max(6, distance(from, goal) * 0.4);
    const spot = (s: number): Point => ({ x: mix(from.x, goal.x, s), y: mix(from.y, goal.y, s) - Math.sin(s * Math.PI) * arc });
    for (let i = 1; i < 12; i++) {
      const p = spot(i / 12);
      disc(ctx, p.x, p.y - 2, 0.55, 0.55, `rgba(255, 241, 214, ${i / 12 < t ? 0.75 : 0.3})`);
    }
    const at = spot(t);
    drawShape(ctx, thing, at, IN_HAND, '#fff1d6', 0.9 * Math.sin(Math.max(0.12, Math.min(0.95, t)) * Math.PI));
  }

  /** What the tool does that somebody has just taken up for the first time tonight. */
  private drawLesson(ctx: Ctx): void {
    const { lesson, time, calm } = this;
    const at = lesson && this.people.get(lesson.who)?.at;
    if (!lesson || !at) return;
    const age = time - lesson.at - 0.25;
    const alive = Math.min(ease(age, 0, 0.2), 1 - ease(age, LOOP_S, LOOP_S + 0.25));
    drawToolLoop(ctx, lesson.tool, { x: Math.min(90, Math.max(10, at.x)), y: Math.max(15, at.y - 16.5) }, 0.95, age / LOOP_S, { alive, time, calm });
  }

  /** What it has cost, where it has cost it. In every light, and in the lift as well. */
  drawLosses(ctx: Ctx, unit: number): void {
    for (const { nail, at, ...tag } of this.losses) {
      drawLoss(ctx, { ...tag, at: nail, age: this.time - at }, unit, this.calm);
    }
  }

  drawStamps(ctx: Ctx, unit: number): void {
    for (const { text, tone, spot, at } of this.stamps) drawStamp(ctx, text, spot, this.time - at, tone, unit, this.calm);
  }

  /** Out of the megaphone, to the station that is meant. */
  private drawVoice(ctx: Ctx, station: Station): void {
    const from = { x: TOOL_SPOTS.megaphone.x + 5, y: TOOL_SPOTS.megaphone.y - 4 };
    const to = { x: station.box.x + station.box.w / 2, y: station.box.y + station.box.h / 2 };
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const far = distance(from, to);
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const share = this.calm ? (i + 1) / 5 : (this.time * 0.8 + i / 4) % 1;
      const spot = { x: mix(from.x, to.x, share), y: mix(from.y, to.y, share) };
      ctx.strokeStyle = `rgba(255, 241, 214, ${Math.sin(share * Math.PI) * 0.95})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      const r = 2 + share * Math.min(7, far * 0.2);
      ctx.arc(spot.x - Math.cos(angle) * r, spot.y - Math.sin(angle) * r, r, angle - 0.6, angle + 0.6);
      ctx.stroke();
    }
  }

  /** The one half second of the floor that is worth waiting for. */
  private drawFlight(ctx: Ctx, { thing, from, to, at, lasts, own }: Flight): void {
    const { time, calm } = this;
    const age = time - at;
    if (age < 0) return;
    const goal = typeof to === 'number' ? chest(this.people.get(to)?.at ?? from) : to;
    const placeAt = (seconds: number): Point & { readonly t: number } => {
      const t = ease(seconds, 0, lasts);
      return { x: mix(from.x, goal.x, t), y: mix(from.y, goal.y, t) - Math.sin(t * Math.PI) * Math.max(6, distance(from, goal) * 0.5), t };
    };
    const { x, y, t } = placeAt(age);
    const color = isSupply(thing) ? SUPPLY_COLOR[thing] : '#ffd98a';
    if (!calm) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      softGlow(ctx, x, y - 2, own ? 10 : 7, WARM, 0.7 * Math.sin(Math.max(0.15, t) * Math.PI));
      ctx.restore();
      for (let i = 1; i <= 5; i++) {
        const tail = placeAt(Math.max(0, age - i * 0.03));
        disc(ctx, tail.x, tail.y - 2, 1.5 - i * 0.24, 1.5 - i * 0.24, `${color}${['cc', '99', '77', '55', '33'][i - 1]!}`);
      }
    }
    ctx.save();
    ctx.translate(x, y);
    if (!calm) ctx.rotate(Math.sin(t * Math.PI) * 0.5 * Math.sign(goal.x - from.x || 1));
    drawThing(ctx, thing, { x: 0, y: 0 }, IN_HAND * (1 + 0.35 * Math.sin(t * Math.PI)), time);
    ctx.restore();
  }

  private drawLamps(ctx: Ctx): void {
    const { time, calm, lamps, lampsAt, lampsBefore, model } = this;
    if (model.here.rules === null) return;
    const age = time - lampsAt;
    const on = (i: number): number => {
      // They hang on the same fuse as everything else
      if (model.blackout) return 0;
      if (calm) return Number(i < lamps);
      if (i < lamps) return i < lampsBefore ? 1 : clamp01(age / 0.25);
      // One after the other, from the last one back
      return i < lampsBefore ? 1 - clamp01((age - (lampsBefore - 1 - i) * 0.07) / 0.16) : 0;
    };
    ctx.strokeStyle = 'rgba(12, 17, 28, 0.75)';
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    ctx.moveTo(4, 0.6);
    for (const { x, y } of LAMPS) {
      ctx.lineTo(x, y - 1.2);
    }
    ctx.lineTo(96, 0.6);
    ctx.stroke();
    LAMPS.forEach(({ x, y }, i) => {
      const lit = on(i);
      const fresh = i === lamps - 1 && lamps > lampsBefore && !calm ? Math.max(0, 1 - age / 0.7) : 0;
      if (lit > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        softGlow(ctx, x, y, 4.6 + 6 * fresh, WARM, (0.42 + 0.5 * fresh) * lit);
        ctx.restore();
      }
      disc(ctx, x, y, 1.35, 1.5, '#0c111c');
      disc(ctx, x, y, 1.02, 1.18, lit > 0.5 ? '#ffd98a' : '#3a4364');
      if (lit > 0.5) disc(ctx, x - 0.3, y - 0.35, 0.35, 0.4, '#ffffff');
    });
    // Whose slip it was: a spark falls down to them
    const culprit = model.lampsOutBy === null ? undefined : this.people.get(model.lampsOutBy);
    if (culprit && lamps < lampsBefore && age < 0.8 && !calm) {
      const t = ease(age, 0.1, 0.75);
      for (let i = 0; i < 4; i++) {
        const s = Math.max(0, t - i * 0.05);
        disc(ctx, mix(LAMPS[2]!.x, culprit.at.x, s), mix(LAMPS[2]!.y + 2, culprit.at.y - 13, s * s), 0.9 - i * 0.18, 0.9 - i * 0.18, i === 0 ? '#ffd98a' : 'rgba(255, 150, 90, 0.7)');
      }
    }
  }
}

/** Whatever a lift does not take along. */
export type Laid = Supply | Tool | 'coffee';
/** Over the lift, for what has come from elsewhere and what has come together. */
const LIFT_NAIL: Point = { x: 50, y: 15.4 };
const BALLOON_S = 2;
const AGAIN_S = 3.4;
/** For so long a finger on somebody is remembered. */
const POINTED_S = 7;
/** Something that can go from hand to hand. */
const canPass = (model: TeamModel): boolean => canPutDown(model.hands) || model.figure?.is('riding') === true;
/** The floor as it is once a thing is back: the room does not tell us any more, we are in the lift. */
function putBack(goods: Goods, thing: Laid): Goods {
  // Nobody finds a cup that has gone over
  if (thing === 'coffee') return goods;
  if (isTool(thing)) return { ...goods, tools: goods.tools.map((t) => (t.tool === thing ? { ...t, at: 'home' as const } : t)) };
  return { ...goods, loose: [...goods.loose, { id: -1, thing, x: 56, y: 36 }] };
}
const pairOf = (a: number, b: number): string => (a < b ? `${a} ${b}` : `${b} ${a}`);
/** Where the tag of a loss hangs: on the lift, the shelf, the trace, or over whoever was shown out. */
export function nailOf({ why, x, y, thing }: Pick<Loss, 'why' | 'x' | 'y' | 'thing'>): Point {
  if (why === 'theft' && thing) return above(placeOf(thing), 7);
  if (why === 'caught' || why === 'guest' || why === 'blackout') return LIFT_NAIL;
  return { x, y: Math.max(12, y - (why === 'rude' ? 13 : 9)) };
}

/** On the station itself: over it hangs the clock of whatever rings there next. */
export const missNail = (s: Station): Point => ({ x: s.box.x + s.box.w / 2, y: bubbleAt(s).y + 9 });

const chest = ({ x, y }: Point): Point => ({ x, y: y - 3.2 });
const above = ({ x, y }: Point, up: number): Point => ({ x, y: Math.max(9, y - up) });
const nearestStation = (at: Point): Station => [...OFFICE.room.stations].sort((a, b) => distance(a.front, at) - distance(b.front, at))[0]!;
/** On top of the station, away from its clock. */
export const perchOf = ({ box: b, wall }: Station): Point => (wall === 'top' ? { x: b.x < 50 ? b.x + 2.4 : b.x + b.w - 2.4, y: b.y + 0.6 } : { x: wall === 'left' ? b.x + 13.6 : b.x + 2.6, y: b.y + 1.2 });
