import { TEAM_BOTS } from '../content/team-bots';
import { clampToBox, createRng, distance, shuffled, type Box, type Point } from '../engine';
import { deriveSeed, pick, type Rng } from '../engine/rng';
import { toLook } from '../meta/look';
import { encodeWear, NOTHING_CHOSEN, openParts, putOn } from '../meta/wardrobe';
import { COWORKERS, type TeamBotSkill } from './bot';
import { LOBBY_DOOR, LOBBY_ROOM } from './building';
import { TEAM } from './config';
import { hasteOf } from './lobby-fun';
import { LOBBY_OBJECTS, LOBBY_OBSTACLES, onEmblem, within } from './lobby-objects';
import type { Appearance, LobbyFun } from './protocol';
import { outside, routeTo } from './route';
import type { TeamTitle } from './words';

/**
 * Mesai arkadaşları: the people the building itself brings along while few are there
 * (docs/game-design-faz-9.md §12). On a floor each of them is a `TeamBot`; here is who they are,
 * and what they do with themselves in the lobby. The room (room.ts) decides how many there are.
 */

/** What survives a sleep; everything else follows from the number. */
export interface SavedColleague {
  readonly id: number;
  /** Place in the order they are called in, from 0. */
  readonly n: number;
  readonly x: number;
  readonly y: number;
  readonly seat?: number;
  readonly title?: TeamTitle;
}

const LOBBY = { box: LOBBY_ROOM.floor, obstacles: LOBBY_OBSTACLES };

/** The first dozen has a name each; after that the names come round again with a number. */
export function nameOf(n: number): string {
  const { names } = TEAM_BOTS;
  const round = Math.floor(n / names.length);
  return names[n % names.length]! + (round === 0 ? '' : ` ${round + 1}`);
}

/** From the parts everybody has, always the same for the same name. A head without a choice gets the usual hat of the name. */
export function clothesOf(name: string): Appearance {
  const rng = createRng(deriveSeed(0xc107, ...[...name].map((c) => c.codePointAt(0)!)));
  const look = toLook(pick(rng, openParts('look', [])).id)!;
  const head = pick(rng, [null, ...openParts('head', [])]);
  return head === null ? { look } : { look, wear: encodeWear(putOn({ look, wear: NOTHING_CHOSEN }, 'head', head.id, []).wear) };
}

/** One of each kind among every four who come, in an order that changes from evening to evening. */
export function skillOf(seed: number, n: number): TeamBotSkill {
  const size = COWORKERS.length;
  return shuffled(createRng(deriveSeed(seed, 0x5c11, Math.floor(n / size))), COWORKERS)[n % size]!;
}

type Errand = keyof typeof TEAM.bots.errands;
const { errands: ERRANDS, company: COMPANY, pager: PAGER, flee: FLEE } = TEAM.bots;
const KINDS = Object.keys(ERRANDS) as readonly Errand[];

const { sofa, secondSofa, vending, bell, umbrellas, umbrellasBehind, table, tank, tankLeft, tankRight, emblem, pager: phone, plant, windowPlant, directory, bench, poufLeft, poufRight, lift, intercom } = LOBBY_OBJECTS;
const SOFAS = [sofa.zone, secondSofa.zone, bench.zone];
/** So that somebody who comes in still finds a place on a sofa. */
const PER_SOFA = 2;
/** Nobody chooses to stand closer to somebody than this. */
const ELBOW_ROOM = 9;
/** Where standing does something: nobody is to do it by accident. */
const IN_USE: readonly Box[] = [...SOFAS, vending.zone, bell.zone, umbrellas.zone, umbrellasBehind.zone, table.zone, tank.zone, tankLeft.zone, tankRight.zone, emblem.zone, phone.zone, plant.zone, windowPlant.zone, directory.zone, poufLeft.zone, poufRight.zone, intercom.zone, lift.zone];

/** And not at its very edge: places are told to a tenth, which may put them inside. */
const CLEAR = 0.5;

const between = (rng: Rng, [from, to]: readonly [number, number]): number => from + (to - from) * rng();
const inside = (rng: Rng, { x, y, w, h }: Box, margin = 1): Point => ({ x: between(rng, [x + margin, x + w - margin]), y: between(rng, [y + margin, y + h - margin]) });

/** Somebody else in the lobby. */
export interface Someone {
  readonly id: number;
  readonly at: Point;
  /** Where they are going, as far as that is known; where they are otherwise. */
  readonly goal: Point;
  readonly real: boolean;
  /** Stands still, and has not just been put there. */
  readonly stands: boolean;
}

/** What a co-worker knows of the lobby at one moment. */
export interface Around {
  readonly now: number;
  /** Since the last step. */
  readonly seconds: number;
  /** Somebody real has been doing something lately. */
  readonly awake: boolean;
  readonly people: readonly Someone[];
  readonly pager: LobbyFun['pager'];
  /** The phone has gone round among co-workers for long enough. */
  readonly tired: boolean;
  readonly slices: number;
  readonly bellGone: boolean;
  /** What co-workers have said here already; whoever says it adds it. */
  readonly said: Set<Errand>;
}
type Step = (Point & { readonly w: boolean }) | null;

/**
 * One of them between two rounds: goes somewhere, stays a while, goes somewhere else. Keeps a real
 * person company now and then, runs from the phone of the watch, and after somebody when it has it.
 */
export class Stroller {
  private readonly rng: Rng;
  private route: readonly Point[] = [];
  /** Where it is going or standing, for the others to keep away from. */
  goal: Point;
  /** On the room's clock: when it has seen enough of where it is, and since when it is there. */
  private until: number;
  private since: number;
  private stay = 0;
  /** Has to go in time, whoever is looking: something would be said again. */
  private brief = false;
  /** Has kept somebody company; next time then. */
  private shyUntil = -Infinity;
  private lookedAt = -Infinity;
  /** Whom it runs after with the phone, since when, and whom it could not get. */
  private prey: { readonly id: number; readonly until: number } | null = null;
  private missed: number | null = null;
  private turnedAt = -Infinity;
  /** It is running away. */
  private scared = false;
  leaving = false;

  /** `wait`: milliseconds until the first steps. */
  constructor(seed: number, at: Point, now: number, wait: number) {
    this.rng = createRng(seed);
    this.goal = { x: at.x, y: at.y };
    this.until = now + wait;
    this.since = now;
  }

  get walking(): boolean {
    return this.route.length > 0;
  }
  /** Its shift is over and it stands at the lift. */
  get gone(): boolean {
    return this.leaving && !this.walking;
  }

  /** To the lift, and out. */
  leave(from: Point): void {
    this.leaving = true;
    this.head(from, LOBBY_DOOR);
  }

  /** Milliseconds until it does something by itself; null when it will not. */
  rests(now: number, awake: boolean, busy: boolean): number | null {
    if (this.walking || (awake && busy)) return 0;
    if (!awake && !this.brief) return null;
    // Real people may stand somewhere at any moment, and hope for company
    return Math.min(Math.max(0, this.until - now), awake ? 1_000 : Infinity);
  }
  /** After a quiet while not everybody gets up in the same moment. */
  stir(now: number): void {
    if (!this.walking) this.until = Math.max(this.until, now + 500 + this.rng() * 9_000);
  }

  private head(from: Point, goal: Point): void {
    this.route = routeTo(from, goal, LOBBY);
    this.goal = this.route.at(-1) ?? from;
  }

  /** Lets some time pass. Answers with the next place to be at, or null for staying put. */
  step(id: number, at: Point, around: Around): Step {
    if (this.leaving) return this.walk(at, TEAM.bots.leaveSpeed, around);
    const { pager, now } = around;
    if (pager?.by === id) return this.carry(at, pager, around);
    this.prey = null;
    this.missed = null;
    const holder = pager && around.awake ? around.people.find((p) => p.id === pager.by) : undefined;
    if (holder && distance(holder.at, at) < FLEE.from) return this.flee(at, holder, around);
    if (this.scared) {
      this.scared = false;
      this.route = [];
      this.since = now;
      this.until = now + 1_000 + this.rng() * 4_000;
      return { ...at, w: false };
    }
    if (!this.walking) {
      const errand = this.keepCompany(around) ?? this.moveOn(around);
      if (!errand) return null;
      this.stay = errand.seconds * 1000;
      this.brief = errand.brief;
      this.head(at, errand.goal);
    }
    return this.walk(at, TEAM.bots.strollSpeed, around);
  }

  private walk(at: Point, speed: number, { now, seconds }: Around): Step {
    let left = speed * seconds;
    let here: Point = { x: at.x, y: at.y };
    while (this.route.length > 0) {
      const next = this.route[0]!;
      const away = distance(here, next);
      if (away > left) {
        const share = left / away;
        return { x: here.x + (next.x - here.x) * share, y: here.y + (next.y - here.y) * share, w: true };
      }
      left -= away;
      here = next;
      this.route = this.route.slice(1);
    }
    this.since = now;
    this.until = now + this.stay;
    return { ...here, w: false };
  }

  // --- "Nöbet kimde?" -------------------------------------------------------------------

  private carry(at: Point, pager: NonNullable<LobbyFun['pager']>, around: Around): Step {
    const { now, awake, tired, people } = around;
    this.scared = false;
    this.brief = false;
    this.stay = 1_500;
    // Nobody is looking: it goes back by itself after a while
    if (!awake) return this.halt(at);
    const speed = TEAM.lobby.speed * hasteOf({ pager }, pager.by, now);
    if (tired) {
      if (this.walking && within(this.goal, phone.zone)) return this.walk(at, speed, around);
      if (within(at, phone.zone)) return this.halt(at);
      this.head(at, phone.front());
      return this.walk(at, speed, around);
    }
    if (now - pager.since < PAGER.startMs) return this.halt(at);
    let prey = this.prey && now < this.prey.until ? people.find((p) => p.id === this.prey!.id) : undefined;
    if (!prey) {
      this.missed = this.prey?.id ?? null;
      const others = people.filter((p) => p.id !== pager.from);
      const inReach = (list: readonly Someone[]): Someone | undefined => {
        const far = (p: Someone): number => distance(p.at, at) - (p.real ? PAGER.preferred : 0);
        return [...list].sort((a, b) => far(a) - far(b) || a.id - b.id)[0];
      };
      prey = inReach(others.filter((p) => p.id !== this.missed)) ?? inReach(others) ?? inReach(people);
      if (!prey) return this.halt(at);
      this.prey = { id: prey.id, until: now + PAGER.chaseMs };
      this.turnedAt = -Infinity;
    }
    if (now - this.turnedAt >= PAGER.turnMs || !this.walking) {
      this.turnedAt = now;
      this.head(at, prey.at);
    }
    return this.walk(at, speed, around);
  }

  private halt(at: Point): Step {
    if (!this.walking) return null;
    this.route = [];
    return { x: at.x, y: at.y, w: false };
  }

  /** Not very fast, and not very clever. */
  private flee(at: Point, holder: Someone, around: Around): Step {
    const { now } = around;
    if (!this.scared || !this.walking || now - this.turnedAt >= FLEE.turnMs) {
      this.scared = true;
      this.brief = false;
      this.turnedAt = now;
      let best = at;
      let most = -Infinity;
      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const spot = outside(clampToBox({ x: at.x + Math.cos(angle) * FLEE.far, y: at.y + Math.sin(angle) * FLEE.far }, LOBBY.box), LOBBY.obstacles, LOBBY.box);
        // Not through the arms of the one it runs from, and rather far than near
        const worth = distance(spot, holder.at) - 0.3 * distance(spot, at) + this.rng() * 3;
        if (worth > most) [best, most] = [spot, worth];
      }
      this.stay = 1_000;
      this.head(at, best);
    }
    return this.walk(at, FLEE.speed, around);
  }

  // --- What there is to do --------------------------------------------------------------

  private moveOn(around: Around): Plan | null {
    const { now, awake } = around;
    if (now < this.until || (!awake && !this.brief)) return null;
    // Nobody is looking any more: out from under the umbrella, and no further
    return awake ? this.choose(around) : { goal: this.freeSpot(around), seconds: 1, brief: false };
  }

  /** Two or three bodies are more fun than one, and a real person alone in here has only these. */
  private keepCompany({ now, awake, people }: Around): Plan | null {
    if (!awake || now < this.shyUntil || now - this.since < COMPANY.settledMs || now - this.lookedAt < 1_000) return null;
    this.lookedAt = now;
    const taken = (zone: Box): number => people.filter((p) => within(p.goal, zone)).length;
    const hopes = (zone: Box): boolean => people.some((p) => p.real && p.stands && within(p.at, zone));
    const here = (zone: Box): boolean => within(this.goal, zone);
    let goal: Point | null = null;
    let kind: Errand = 'emblem';
    if (!onEmblem(this.goal) && people.some((p) => p.real && p.stands && onEmblem(p.at)) && people.filter((p) => !p.real && onEmblem(p.goal)).length < COMPANY.onEmblem) goal = this.placeOnEmblem(people);
    else if (!here(umbrellas.zone) && (hopes(umbrellas.zone) || hopes(umbrellasBehind.zone)) && taken(umbrellas.zone) + taken(umbrellasBehind.zone) === 1) [goal, kind] = [inside(this.rng, umbrellas.zone, 1.4), 'umbrella'];
    else if (!here(tankRight.zone) && hopes(tankLeft.zone) && taken(tankRight.zone) + taken(tank.zone) === 0) [goal, kind] = [inside(this.rng, tankRight.zone), 'fish'];
    else if (!here(tankLeft.zone) && hopes(tankRight.zone) && taken(tankLeft.zone) + taken(tank.zone) === 0) [goal, kind] = [inside(this.rng, tankLeft.zone), 'fish'];
    if (!goal || this.rng() >= COMPANY.chance) return null;
    this.shyUntil = now + COMPANY.shyMs;
    return { goal, seconds: between(this.rng, ERRANDS[kind].stay) + (kind === 'emblem' ? 2 : 0), brief: false };
  }

  private placeOnEmblem(people: readonly Someone[]): Point | null {
    for (let i = 0; i < 12; i++) {
      const spot = inside(this.rng, emblem.zone, 2);
      if (onEmblem(spot) && people.every((p) => distance(p.goal, spot) > 5.5)) return spot;
    }
    return null;
  }

  private choose(around: Around): Plan {
    const { rng } = this;
    const { people, said, slices, bellGone } = around;
    let dice = rng();
    const kind = KINDS.find((k) => (dice -= ERRANDS[k].share) < 0) ?? 'look';
    const seconds = between(rng, ERRANDS[kind].stay);
    const plan = (goal: Point, brief = false): Plan => ({ goal, seconds: brief ? TEAM.bots.briefly : seconds, brief });
    /** Nobody is there or on the way, and it does not stand there itself. */
    const free = (...zones: readonly Box[]): boolean => !zones.some((zone) => within(this.goal, zone) || people.some((p) => within(p.goal, zone)));
    switch (kind) {
      case 'sit': {
        const sofas = SOFAS.filter((zone) => !within(this.goal, zone) && people.filter((p) => within(p.goal, zone)).length < PER_SOFA);
        if (sofas.length > 0) return plan(inside(rng, pick(rng, sofas), 1.5));
        break;
      }
      case 'can':
        if (free(vending.zone)) return plan(vending.front());
        break;
      case 'bell':
        if (!bellGone && free(bell.zone)) return plan(bell.front());
        break;
      case 'fish':
        if (free(tank.zone, tankLeft.zone, tankRight.zone)) return plan(tank.front(inside(rng, tank.zone, 3)));
        break;
      case 'umbrella':
        if (!free(umbrellas.zone, umbrellasBehind.zone)) break;
        if (said.has('umbrella')) return plan(umbrellas.front(), true);
        said.add('umbrella');
        return { ...plan(umbrellas.front()), brief: true };
      case 'pizza':
        // One slice for all of them: the box is for those who are really hungry
        if (said.has('pizza') || slices < 3 || !free(table.zone)) break;
        said.add('pizza');
        return { ...plan(table.front()), brief: true };
      default:
        break;
    }
    return { goal: this.freeSpot(around), seconds: between(rng, ERRANDS.look.stay), brief: false };
  }

  /** Somewhere on the floor with nobody near and nothing to use; the least crowded of a few when it is full. */
  private freeSpot({ people }: Around): Point {
    let best: Point | null = null;
    let room = -1;
    for (let i = 0; i < 16 && room < ELBOW_ROOM; i++) {
      const spot = outside(inside(this.rng, LOBBY.box, 3), LOBBY.obstacles, LOBBY.box);
      if (IN_USE.some(({ x, y, w, h }) => within(spot, { x: x - CLEAR, y: y - CLEAR, w: w + 2 * CLEAR, h: h + 2 * CLEAR }))) continue;
      const near = Math.min(Infinity, ...people.map((p) => distance(p.goal, spot)));
      if (near > room) [best, room] = [spot, near];
    }
    return best ?? { x: 26, y: 40 };
  }
}

interface Plan {
  readonly goal: Point;
  readonly seconds: number;
  readonly brief: boolean;
}
